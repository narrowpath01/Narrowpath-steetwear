import prisma from "./db";

/**
 * Helper to format phone to E.164 (country code +91 for India if not already present)
 */
function formatE164Phone(phoneNumber: string): string {
  let formatted = phoneNumber.replace(/\D/g, "");
  // Strip leading 0 on 11-digit Indian mobile numbers (e.g. 09318335415)
  if (formatted.length === 11 && formatted.startsWith("0")) {
    formatted = formatted.slice(1);
  }
  if (formatted.length === 10) {
    formatted = `91${formatted}`;
  }
  if (!formatted.startsWith("+")) {
    formatted = `+${formatted}`;
  }
  return formatted;
}

export interface WhatsAppDispatchStatus {
  attempted: boolean;
  success: boolean;
  to?: string;
  messageId?: string;
  mode?: "template" | "text" | "mock";
  templateError?: string;
  error?: string;
  mock?: boolean;
}

export interface WhatsAppHealthResult {
  healthy: boolean;
  displayPhoneNumber?: string;
  canSendMessage?: string;
  blockingErrors: string[];
}

export interface OrderStatusWhatsAppResult {
  customer: WhatsAppDispatchStatus;
  owner: WhatsAppDispatchStatus;
  health?: WhatsAppHealthResult;
}

/**
 * Checks Meta Graph API health_status for the configured WHATSAPP_PHONE_NUMBER_ID
 * to catch billing/WABA blocks (e.g. error 141006) that still return HTTP 200 on /messages.
 */
export async function checkWhatsAppPhoneHealth(): Promise<WhatsAppHealthResult> {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    return { healthy: true, blockingErrors: [] };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v18.0/${phoneNumberId}?fields=display_phone_number,status,name_status,health_status`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const data = await res.json();
    if (!res.ok) {
      return {
        healthy: false,
        blockingErrors: [data?.error?.message || "Invalid WhatsApp Phone Number ID or Token"],
      };
    }

    const canSend = data?.health_status?.can_send_message;
    const entities: Array<{
      entity_type?: string;
      can_send_message?: string;
      errors?: Array<{ error_code?: number; error_description?: string }>;
    }> = data?.health_status?.entities || [];
    const blockingErrors: string[] = [];

    for (const ent of entities) {
      if (ent.can_send_message === "BLOCKED" && Array.isArray(ent.errors)) {
        for (const err of ent.errors) {
          blockingErrors.push(
            `[${ent.entity_type || "META"} Error ${err.error_code ?? ""}]: ${err.error_description || "Blocked"}`
          );
        }
      }
    }

    return {
      healthy: canSend !== "BLOCKED" && blockingErrors.length === 0,
      displayPhoneNumber: data?.display_phone_number,
      canSendMessage: canSend,
      blockingErrors,
    };
  } catch (err: unknown) {
    return {
      healthy: false,
      blockingErrors: [err instanceof Error ? err.message : "Failed to verify Meta WhatsApp health"],
    };
  }
}

async function logWhatsAppNotification(entry: {
  orderId?: string;
  recipient: string;
  event: string;
  status: string;
  messageId?: string;
  error?: string;
}) {
  try {
    await prisma.notificationLog.create({
      data: {
        channel: "WHATSAPP",
        recipient: entry.recipient,
        event: entry.event,
        orderId: entry.orderId || null,
        status: entry.status,
        provider: "META",
        providerMessageId: entry.messageId || null,
        error: entry.error || null,
      },
    });
  } catch (logErr) {
    console.warn("[WhatsApp NotificationLog Warn]:", logErr);
  }
}

async function sendMetaTextMessage(
  to: string,
  body: string,
  logContext: string,
  meta?: { orderId?: string; event?: string; templateError?: string }
): Promise<WhatsAppDispatchStatus> {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    console.log(`\n--- [WHATSAPP MOCK SEND (${logContext})] ---`);
    console.log(`To Number: ${to}`);
    console.log(`Message:\n${body}`);
    console.log(`---------------------------------------------\n`);
    return { attempted: true, success: true, to, mode: "mock", mock: true };
  }

  const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: {
        preview_url: false,
        body,
      },
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    const errMsg = data?.error?.message || "WhatsApp API request failed";
    console.error(`[WhatsApp API Text Error (${logContext})]:`, JSON.stringify(data, null, 2));
    if (meta?.event) {
      await logWhatsAppNotification({
        orderId: meta.orderId,
        recipient: to,
        event: meta.event,
        status: "FAILED",
        error: meta.templateError ? `Template: ${meta.templateError} | Text: ${errMsg}` : errMsg,
      });
    }
    return { attempted: true, success: false, to, mode: "text", templateError: meta?.templateError, error: errMsg };
  }

  const messageId = data.messages?.[0]?.id;
  console.log(`[WhatsApp API Success (${logContext})]: Sent to ${to}. Message ID: ${messageId}`);
  if (meta?.event) {
    await logWhatsAppNotification({
      orderId: meta.orderId,
      recipient: to,
      event: meta.event,
      status: "ACCEPTED",
      messageId,
      error: meta.templateError ? `Template fallback: ${meta.templateError}` : undefined,
    });
  }
  return { attempted: true, success: true, to, mode: "text", templateError: meta?.templateError, messageId };
}

async function sendMetaTemplateWithFallback(params: {
  to: string;
  templateName: string;
  templateParameters: { type: "text"; text: string }[];
  fallbackText: string;
  logContext: string;
  orderId?: string;
  event?: string;
}): Promise<WhatsAppDispatchStatus> {
  const { to, templateName, templateParameters, fallbackText, logContext, orderId, event } = params;
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    return sendMetaTextMessage(to, fallbackText, logContext, { orderId, event });
  }

  const useTemplate = process.env.WHATSAPP_USE_TEMPLATE === "true";
  let templateError: string | undefined;

  if (useTemplate) {
    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: "en" },
          components: [
            {
              type: "body",
              parameters: templateParameters,
            },
          ],
        },
      }),
    });

    const data = await response.json();
    if (response.ok) {
      const messageId = data.messages?.[0]?.id;
      console.log(`[WhatsApp API Success (Template ${logContext})]: Sent to ${to}. Message ID: ${messageId}`);
      if (event) {
        await logWhatsAppNotification({
          orderId,
          recipient: to,
          event,
          status: "ACCEPTED",
          messageId,
        });
      }
      return { attempted: true, success: true, to, mode: "template", messageId };
    }

    templateError = data?.error?.message || `Template ${templateName} failed`;
    console.error(`[WhatsApp API Template Error (${logContext}), falling back to text]:`, JSON.stringify(data, null, 2));
  }

  return sendMetaTextMessage(to, fallbackText, logContext, { orderId, event, templateError });
}

/**
 * Helper to build details string for order items
 */
function buildItemsString(items: any[]): string {
  if (!items || items.length === 0) {
    return "- No items found";
  }
  return items.map(item => {
    const prodTitle = item.variant?.product?.title || "Unknown Product";
    const varTitle = item.variant?.title || "Standard";
    return `- ${prodTitle} (Size: ${varTitle}) x${item.quantity}`;
  }).join("\n");
}

/**
 * Meta WhatsApp template body variables disallow newlines, tabs, and >4 consecutive spaces.
 */
function toTemplateParam(value: string | null | undefined, fallback = "N/A"): string {
  const cleaned = (value || "")
    .replace(/[\r\n\t]+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || fallback;
}

/**
 * Sends a WhatsApp notification to the customer when an order is created and manifested in Delhivery.
 */
export async function sendWhatsAppNotification(orderId: string, trackingNumber: string) {
  try {
    // 1. Fetch Order, Address, and Item details
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        address: true,
        items: {
          include: {
            variant: {
              include: { product: true }
            }
          }
        }
      }
    });

    if (!order || !order.address) {
      console.error(`[WhatsApp API] Order ${orderId} or Address record not found.`);
      return;
    }

    const customerPhone = order.address.phoneNumber;
    if (!customerPhone) {
      console.error(`[WhatsApp API] Customer phone number is missing for order ${orderId}.`);
      return;
    }

    const formattedPhone = formatE164Phone(customerPhone);
    const shortOrderId = orderId.slice(-8).toUpperCase();
    const amountStr = `INR ${order.amount}`;
    const itemsStr = buildItemsString(order.items);
    const customerName = `${order.address.firstName} ${order.address.lastName}`;
    const fullAddress = `${order.address.street}, ${order.address.city}, ${order.address.state} - ${order.address.pinCode}`;
    const nextAuthUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
    const invoiceUrl = `${nextAuthUrl}/profile/orders`;

    const token = process.env.WHATSAPP_API_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    const messageText = 
      `*NARROW PATH*\n\n` +
      `Hi ${customerName},\n` +
      `Your order *#${shortOrderId}* has been confirmed!\n\n` +
      `*Order Details:*\n` +
      `${itemsStr}\n\n` +
      `*Delivery Address:*\n` +
      `${fullAddress}\n\n` +
      `*Tracking Info:*\n` +
      `- Courier: Delhivery\n` +
      `- Tracking AWB: ${trackingNumber}\n\n` +
      `*View Full Invoice:*\n` +
      `${invoiceUrl}\n\n` +
      `We've shipped your package. You can track its movement directly in your dashboard.\n\n` +
      `Thank you for choosing Narrow Path.`;

    if (!token || !phoneNumberId) {
      console.log(`\n--- [WHATSAPP NOTIFICATION MOCK SEND (CUSTOMER CONFIRMATION)] ---`);
      console.log(`From Number ID: ${phoneNumberId || "MOCK_SENDER_ID"}`);
      console.log(`To Number:      ${formattedPhone}`);
      console.log(`Message:\n${messageText}`);
      console.log(`------------------------------------------------------------------\n`);
      return;
    }

    // Official Meta WhatsApp Business API Request
    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    
    // Fallback: If WHATSAPP_USE_TEMPLATE is disabled, send custom text, otherwise template
    const useTemplate = process.env.WHATSAPP_USE_TEMPLATE === "true";
    let templateFailed = false;
    let data;

    if (useTemplate) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: formattedPhone,
          type: "template",
          template: {
            name: "order_confirmation",
            language: { code: "en" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: toTemplateParam(customerName, "Customer") },
                  { type: "text", text: toTemplateParam(shortOrderId) },
                  { type: "text", text: toTemplateParam(itemsStr) },
                  { type: "text", text: toTemplateParam(fullAddress) },
                  { type: "text", text: toTemplateParam(trackingNumber) },
                  { type: "text", text: toTemplateParam(amountStr) }
                ]
              }
            ]
          }
        })
      });
      data = await response.json();
      if (!response.ok) {
        console.error(`[WhatsApp API Template Error, falling back to text]:`, JSON.stringify(data, null, 2));
        templateFailed = true;
      } else {
        console.log(`[WhatsApp API Success (Template)]: Confirmation sent to ${formattedPhone}. Message ID: ${data.messages?.[0]?.id}`);
      }
    }

    if (!useTemplate || templateFailed) {
      const textResponse = await fetch(url, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: formattedPhone,
          type: "text",
          text: {
            preview_url: false,
            body: messageText
          }
        })
      });
      data = await textResponse.json();
      if (!textResponse.ok) {
        console.error(`[WhatsApp API Text Error]:`, JSON.stringify(data, null, 2));
      } else {
        console.log(`[WhatsApp API Success (Text)]: Confirmation sent to ${formattedPhone}. Message ID: ${data.messages?.[0]?.id}`);
      }
    }

  } catch (error) {
    console.error(`[WhatsApp API Exception]:`, error);
  }
}

/**
 * Sends a WhatsApp notification to the store owner (+91 9894781426) when a new order is paid.
 */
export async function sendOwnerWhatsAppNotification(orderId: string, trackingNumber?: string | null) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { 
        address: true,
        items: {
          include: {
            variant: {
              include: { product: true }
            }
          }
        }
      }
    });

    if (!order || !order.address) {
      console.error(`[WhatsApp Owner API] Order ${orderId} or Address record not found.`);
      return;
    }

    const shortOrderId = orderId.slice(-8).toUpperCase();
    const amountStr = `INR ${order.amount}`;
    const rawOwnerPhone = process.env.WHATSAPP_OWNER_PHONE;
    if (!rawOwnerPhone) {
      console.warn(`[WhatsApp Owner API]: WHATSAPP_OWNER_PHONE is not configured in .env. Skipping owner notification.`);
      return;
    }
    const ownerPhone = formatE164Phone(rawOwnerPhone);
    const itemsStr = buildItemsString(order.items);

    const fullAddress = `${order.address.street}, ${order.address.city}, ${order.address.state} - ${order.address.pinCode}`;
    const messageText = 
      `*NARROW PATH - NEW ORDER RECEIVED!*\n\n` +
      `Order *#${shortOrderId}* has been successfully paid and created!\n\n` +
      `*Order Items:*\n` +
      `${itemsStr}\n\n` +
      `*Details:*\n` +
      `- Amount: ${amountStr}\n` +
      `- Customer: ${order.address.firstName} ${order.address.lastName}\n` +
      `- Phone: ${order.address.phoneNumber}\n` +
      `- Address: ${fullAddress}\n` +
      `- AWB/Tracking: ${trackingNumber || "Manifest pending or failed"}\n\n` +
      `Please prepare the shipment. Delhivery manifest has been generated automatically.`;

    await sendMetaTemplateWithFallback({
      to: ownerPhone,
      templateName: "admin_order_notification",
      templateParameters: [
        { type: "text", text: toTemplateParam(shortOrderId) },
        { type: "text", text: toTemplateParam(itemsStr) },
        { type: "text", text: toTemplateParam(amountStr) },
        { type: "text", text: toTemplateParam(`${order.address.firstName} ${order.address.lastName}`, "Customer") },
        { type: "text", text: toTemplateParam(order.address.phoneNumber, "N/A") },
        { type: "text", text: toTemplateParam(fullAddress) },
        { type: "text", text: toTemplateParam(trackingNumber, "Manifest pending or failed") }
      ],
      fallbackText: messageText,
      logContext: "OWNER NEW ORDER",
    });

  } catch (error) {
    console.error(`[WhatsApp Owner API Exception]:`, error);
  }
}

/**
 * Sends an order cancellation notification to the customer when they cancel an order.
 */
export async function sendCustomerWhatsAppCancellation(orderId: string) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        address: true,
        items: {
          include: {
            variant: {
              include: { product: true }
            }
          }
        }
      }
    });

    if (!order || !order.address) {
      console.error(`[WhatsApp API] Order ${orderId} or Address record not found for cancellation.`);
      return;
    }

    const customerPhone = order.address.phoneNumber;
    if (!customerPhone) return;

    const formattedPhone = formatE164Phone(customerPhone);
    const shortOrderId = orderId.slice(-8).toUpperCase();
    const itemsStr = buildItemsString(order.items);
    const customerName = `${order.address.firstName} ${order.address.lastName}`;

    const token = process.env.WHATSAPP_API_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    const messageText = 
      `*NARROW PATH - ORDER CANCELLED*\n\n` +
      `Hi ${customerName},\n` +
      `Your order *#${shortOrderId}* has been successfully cancelled.\n\n` +
      `*Cancelled Items:*\n` +
      `${itemsStr}\n\n` +
      `We have initiated a refund of INR ${order.amount} back to your original payment method. It should reflect in your account within 5-7 business days.\n\n` +
      `We hope to serve you again soon!\n\n` +
      `Narrow Path Support`;

    if (!token || !phoneNumberId) {
      console.log(`\n--- [WHATSAPP NOTIFICATION MOCK SEND (CUSTOMER CANCELLATION)] ---`);
      console.log(`To Number: ${formattedPhone}`);
      console.log(`Message:\n${messageText}`);
      console.log(`-----------------------------------------------------------------\n`);
      return;
    }

    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    const useTemplate = process.env.WHATSAPP_USE_TEMPLATE === "true";
    let templateFailed = false;
    let data;

    if (useTemplate) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: formattedPhone,
          type: "template",
          template: {
            name: "order_cancellation",
            language: { code: "en" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: toTemplateParam(customerName, "Customer") },
                  { type: "text", text: toTemplateParam(shortOrderId) },
                  { type: "text", text: toTemplateParam(`INR ${order.amount}`) }
                ]
              }
            ]
          }
        })
      });
      data = await response.json();
      if (!response.ok) {
        console.error(`[WhatsApp API Cancellation Template Error, falling back to text]:`, JSON.stringify(data, null, 2));
        templateFailed = true;
      } else {
        console.log(`[WhatsApp API Success (Cancellation Template)]: Cancellation sent to customer. Message ID: ${data.messages?.[0]?.id}`);
      }
    }

    if (!useTemplate || templateFailed) {
      const textResponse = await fetch(url, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: formattedPhone,
          type: "text",
          text: {
            preview_url: false,
            body: messageText
          }
        })
      });
      data = await textResponse.json();
      if (!textResponse.ok) {
        console.error(`[WhatsApp API Cancellation Text Error]:`, JSON.stringify(data, null, 2));
      } else {
        console.log(`[WhatsApp API Success (Cancellation Text)]: Cancellation sent to customer. Message ID: ${data.messages?.[0]?.id}`);
      }
    }

  } catch (error) {
    console.error(`[WhatsApp API Cancellation Exception]`, error);
  }
}

/**
 * Sends an order cancellation notification to the store owner when an order is cancelled.
 */
export async function sendOwnerWhatsAppCancellation(orderId: string) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        address: true,
        items: {
          include: {
            variant: {
              include: { product: true }
            }
          }
        }
      }
    });

    if (!order || !order.address) return;

    const shortOrderId = orderId.slice(-8).toUpperCase();
    const amountStr = `INR ${order.amount}`;
    const rawOwnerPhone = process.env.WHATSAPP_OWNER_PHONE;
    if (!rawOwnerPhone) {
      console.warn(`[WhatsApp Owner API]: WHATSAPP_OWNER_PHONE is not configured in .env. Skipping cancellation alert.`);
      return;
    }
    const ownerPhone = formatE164Phone(rawOwnerPhone);
    const itemsStr = buildItemsString(order.items);
    const customerName = `${order.address.firstName} ${order.address.lastName}`;
    const messageText = 
      `*NARROW PATH - ORDER CANCELLED BY CUSTOMER*\n\n` +
      `Order *#${shortOrderId}* has been cancelled by the customer within the 15-minute window.\n\n` +
      `*Cancelled Items:*\n` +
      `${itemsStr}\n\n` +
      `*Details:*\n` +
      `- Amount: ${amountStr}\n` +
      `- Customer: ${customerName}\n` +
      `- Phone: ${order.address.phoneNumber}\n\n` +
      `Please stop shipment processing for this order.`;

    await sendMetaTemplateWithFallback({
      to: ownerPhone,
      templateName: "admin_cancellation_notification",
      templateParameters: [
        { type: "text", text: toTemplateParam(shortOrderId) },
        { type: "text", text: toTemplateParam(itemsStr) },
        { type: "text", text: toTemplateParam(amountStr) },
        { type: "text", text: toTemplateParam(customerName, "Customer") },
        { type: "text", text: toTemplateParam(order.address.phoneNumber, "N/A") }
      ],
      fallbackText: messageText,
      logContext: "OWNER CANCELLATION",
    });

  } catch (error) {
    console.error(`[WhatsApp Owner API Cancellation Exception]`, error);
  }
}

/**
 * Sends a return/exchange request notification to the store owner when a customer submits one.
 */
export async function sendOwnerWhatsAppReturnRequest(orderId: string) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        address: true,
        returnRequest: true,
        items: {
          include: {
            variant: {
              include: { product: true }
            }
          }
        }
      }
    });

    if (!order || !order.address || !order.returnRequest) return;

    const shortOrderId = orderId.slice(-8).toUpperCase();
    const amountStr = `INR ${order.amount}`;
    const rawOwnerPhone = process.env.WHATSAPP_OWNER_PHONE;
    if (!rawOwnerPhone) {
      console.warn(`[WhatsApp Owner API]: WHATSAPP_OWNER_PHONE is not configured in .env. Skipping return request alert.`);
      return;
    }
    const ownerPhone = formatE164Phone(rawOwnerPhone);
    const itemsStr = buildItemsString(order.items);
    const customerName = `${order.address.firstName} ${order.address.lastName}`;
    const retReq = order.returnRequest;
    const messageText = 
      `*NARROW PATH - NEW RETURN/EXCHANGE CLAIM*\n\n` +
      `A new return/exchange request has been submitted for Order *#${shortOrderId}*.\n\n` +
      `*Claim Details:*\n` +
      `- Type: ${retReq.type}\n` +
      `- Reason: ${retReq.reason}\n` +
      `- Defective Claim: ${retReq.isDefective ? "YES (Fees waived)" : "NO"}\n` +
      `- Evidence Link: ${retReq.mediaUrl}\n\n` +
      `*Order Details:*\n` +
      `${itemsStr}\n` +
      `- Total Paid: ${amountStr}\n` +
      `- Customer: ${customerName}\n` +
      `- Customer Phone: ${order.address.phoneNumber}\n\n` +
      `Please review this claim in the admin panel.`;

    await sendMetaTemplateWithFallback({
      to: ownerPhone,
      templateName: "admin_return_notification",
      templateParameters: [
        { type: "text", text: toTemplateParam(shortOrderId) },
        { type: "text", text: toTemplateParam(retReq.type) },
        { type: "text", text: toTemplateParam(retReq.reason) },
        { type: "text", text: retReq.isDefective ? "YES (Fees waived)" : "NO" },
        { type: "text", text: toTemplateParam(retReq.mediaUrl) },
        { type: "text", text: toTemplateParam(itemsStr) },
        { type: "text", text: toTemplateParam(amountStr) },
        { type: "text", text: toTemplateParam(customerName, "Customer") },
        { type: "text", text: toTemplateParam(order.address.phoneNumber, "N/A") }
      ],
      fallbackText: messageText,
      logContext: "OWNER RETURN CLAIM",
    });

  } catch (error) {
    console.error(`[WhatsApp Owner API Return Claim Exception]`, error);
  }
}

/**
 * Sends a real-time OTP verification code to a customer's phone number via WhatsApp.
 */
export async function sendOtpWhatsApp(phoneNumber: string, otpCode: string): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const token = process.env.WHATSAPP_API_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    const digitsOnly = phoneNumber.replace(/\D/g, "").slice(-10);
    if (digitsOnly.length < 10) {
      return { success: false, error: "Invalid mobile number" };
    }
    const formattedPhone = `91${digitsOnly}`;

    const messageText = 
      `*NARROW PATH STREETWEAR* ⚡\n\n` +
      `Your login verification code is: *${otpCode}*\n\n` +
      `⏱️ Valid for 5 minutes.\n` +
      `⚠️ Do not share this code with anyone.\n\n` +
      `Walk by faith, not by sight.`;

    if (!token || !phoneNumberId) {
      console.warn("[WhatsApp OTP]: WHATSAPP_API_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured in .env");
      return { success: false, error: "WhatsApp credentials not configured" };
    }

    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: formattedPhone,
        type: "text",
        text: {
          preview_url: false,
          body: messageText,
        },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error(`[WhatsApp OTP Error]: Failed to send to ${formattedPhone}`, JSON.stringify(data, null, 2));
      return { success: false, error: data.error?.message || "WhatsApp sending failed" };
    }

    const messageId = data.messages?.[0]?.id;
    console.log(`[WhatsApp OTP Success]: Verification code sent to +${formattedPhone}. Message ID: ${messageId}`);
    return { success: true, messageId };

  } catch (error: any) {
    console.error(`[WhatsApp OTP Exception]:`, error);
    return { success: false, error: error.message || "Failed to dispatch WhatsApp OTP" };
  }
}

const STATUS_COPY_MAP: Record<string, { title: string; customerLine: string }> = {
  CONFIRMED: {
    title: "Order Confirmed",
    customerLine: "Great news! Your order has been confirmed and is being prepared for dispatch.",
  },
  PAID: {
    title: "Order Confirmed",
    customerLine: "Your payment is confirmed and we are preparing your order for dispatch.",
  },
  MANIFESTED: {
    title: "Shipment Manifested",
    customerLine: "Your order has been packed and manifested with our courier partner.",
  },
  PICKED_UP: {
    title: "Order Packed & Picked Up",
    customerLine: "Your order has been packed and picked up by our courier partner.",
  },
  SHIPPED: {
    title: "Order Shipped",
    customerLine: "Your order has been shipped and is on its way to you!",
  },
  IN_TRANSIT: {
    title: "In Transit",
    customerLine: "Your package is currently in transit and moving toward your city.",
  },
  DISPATCHED: {
    title: "Dispatched",
    customerLine: "Your package has been dispatched from our hub.",
  },
  OUT_FOR_DELIVERY: {
    title: "Out for Delivery",
    customerLine: "Exciting update! Your order is *Out for Delivery* today. Please keep your phone reachable.",
  },
  DELIVERED: {
    title: "Order Delivered",
    customerLine: "Your order has been *Delivered*! Thank you for shopping with Narrow Path.",
  },
  CANCELLED: {
    title: "Order Cancelled",
    customerLine: "Your order has been cancelled. If a payment was captured, refund processing will follow.",
  },
  RETURNED: {
    title: "Order Returned",
    customerLine: "Your shipment has been marked as returned. Reach out to support if you need help.",
  },
  RTO: {
    title: "Return to Origin (RTO)",
    customerLine: "Your shipment could not be delivered and is returning to origin. Please contact support.",
  },
  NDR: {
    title: "Delivery Attempt Update",
    customerLine: "Delivery attempt could not be completed. Our courier partner will re-attempt delivery.",
  },
};

/**
 * Sends order/shipping status updates to both the customer and the store owner
 * when order status or shipping carrier status changes (via Admin Panel or Delhivery webhook).
 */
export async function sendOrderStatusUpdateWhatsApp(
  orderId: string,
  options?: { status?: string; shippingStatus?: string }
): Promise<OrderStatusWhatsAppResult> {
  const result: OrderStatusWhatsAppResult = {
    customer: { attempted: false, success: false },
    owner: { attempted: false, success: false },
  };

  try {
    const [order, health] = await Promise.all([
      prisma.order.findUnique({
        where: { id: orderId },
        include: {
          user: { select: { name: true, phone: true } },
          address: true,
          items: {
            include: {
              variant: {
                include: { product: true },
              },
            },
          },
        },
      }),
      checkWhatsAppPhoneHealth(),
    ]);

    result.health = health;

    if (!order) {
      return result;
    }

    if (!health.healthy) {
      const reason =
        health.blockingErrors.join(" | ") ||
        `Meta WhatsApp account status is ${health.canSendMessage || "BLOCKED"}`;
      const rawCustomerPhone = order.address?.phoneNumber || order.user?.phone;
      const rawOwnerPhone = process.env.WHATSAPP_OWNER_PHONE;
      result.customer = {
        attempted: !!rawCustomerPhone,
        success: false,
        to: rawCustomerPhone ? formatE164Phone(rawCustomerPhone) : undefined,
        error: reason,
      };
      result.owner = {
        attempted: !!rawOwnerPhone,
        success: false,
        to: rawOwnerPhone ? formatE164Phone(rawOwnerPhone) : undefined,
        error: reason,
      };
      console.error("[WhatsApp Health Blocked]:", reason);
      return result;
    }

    const effectiveOrderStatus = (options?.status ?? order.status ?? "").toUpperCase();
    const rawShipping = (options?.shippingStatus ?? order.shippingStatus ?? "").trim();
    const normalizedShipping = rawShipping.toUpperCase().replace(/\s+/g, "_");

    const statusKey =
      effectiveOrderStatus === "CANCELLED" || effectiveOrderStatus === "DELIVERED"
        ? effectiveOrderStatus
        : normalizedShipping && normalizedShipping !== "PENDING"
        ? normalizedShipping
        : effectiveOrderStatus || "UPDATED";

    const copy = STATUS_COPY_MAP[statusKey] || {
      title: `Order Update (${rawShipping || effectiveOrderStatus})`,
      customerLine: `There is a new update on your order: *${rawShipping || effectiveOrderStatus}*.`,
    };

    const shortOrderId = orderId.slice(-8).toUpperCase();
    const amountStr = `INR ${order.amount}`;
    const itemsStr = buildItemsString(order.items);
    const trackingCode = order.awb || order.trackingNumber;
    const customerName = order.address
      ? `${order.address.firstName} ${order.address.lastName}`.trim()
      : order.user?.name || "Customer";
    const rawCustomerPhone = order.address?.phoneNumber || order.user?.phone;
    const fullAddress = order.address
      ? `${order.address.street}, ${order.address.city}, ${order.address.state} - ${order.address.pinCode}`
      : "Address not available";
    const nextAuthUrl = process.env.NEXTAUTH_URL || "https://narrowpath.in";
    const trackUrl = `${nextAuthUrl}/profile`;

    const customerMessage =
      `*NARROW PATH - ${copy.title.toUpperCase()}*\n\n` +
      `Hi ${customerName},\n` +
      `${copy.customerLine}\n\n` +
      `*Order ID:* #${shortOrderId}\n` +
      `*Status:* ${effectiveOrderStatus}${rawShipping && rawShipping !== effectiveOrderStatus ? ` (${rawShipping})` : ""}\n` +
      `*Items:*\n${itemsStr}\n` +
      `*Total Amount:* ${amountStr}\n` +
      (trackingCode ? `*Courier:* Delhivery\n*Tracking AWB:* ${trackingCode}\n` : "") +
      `\n*Track Order:* ${trackUrl}\n\n` +
      `Thank you for choosing Narrow Path.`;

    const statusDisplay = `${effectiveOrderStatus}${rawShipping && rawShipping !== effectiveOrderStatus ? ` (${rawShipping})` : ""}`;

    if (rawCustomerPhone) {
      const formattedCustomerPhone = formatE164Phone(rawCustomerPhone);
      if (statusKey === "CONFIRMED" && trackingCode) {
        result.customer = await sendMetaTemplateWithFallback({
          to: formattedCustomerPhone,
          templateName: "order_confirmation",
          templateParameters: [
            { type: "text", text: toTemplateParam(customerName, "Customer") },
            { type: "text", text: toTemplateParam(shortOrderId) },
            { type: "text", text: toTemplateParam(itemsStr) },
            { type: "text", text: toTemplateParam(fullAddress) },
            { type: "text", text: toTemplateParam(trackingCode) },
            { type: "text", text: toTemplateParam(amountStr) },
          ],
          fallbackText: customerMessage,
          logContext: `CUSTOMER STATUS ${statusKey}`,
          orderId,
          event: `CUSTOMER_STATUS_${statusKey}`,
        });
      } else {
        result.customer = await sendMetaTemplateWithFallback({
          to: formattedCustomerPhone,
          templateName: "order_status_update",
          templateParameters: [
            { type: "text", text: toTemplateParam(customerName, "Customer") },
            { type: "text", text: toTemplateParam(copy.customerLine) },
            { type: "text", text: toTemplateParam(shortOrderId) },
            { type: "text", text: toTemplateParam(statusDisplay) },
            { type: "text", text: toTemplateParam(itemsStr) },
            { type: "text", text: toTemplateParam(amountStr) },
            { type: "text", text: toTemplateParam(trackingCode, "Will be updated once dispatched") },
          ],
          fallbackText: customerMessage,
          logContext: `CUSTOMER STATUS ${statusKey}`,
          orderId,
          event: `CUSTOMER_STATUS_${statusKey}`,
        });
      }
    } else {
      result.customer = {
        attempted: false,
        success: false,
        error: "Customer phone number missing on order",
      };
    }

    const rawOwnerPhone = process.env.WHATSAPP_OWNER_PHONE;
    if (rawOwnerPhone) {
      const formattedOwnerPhone = formatE164Phone(rawOwnerPhone);
      const ownerMessage =
        `*NARROW PATH - ORDER STATUS UPDATED*\n\n` +
        `Order *#${shortOrderId}* is now *${copy.title}*.\n\n` +
        `*Status:* ${effectiveOrderStatus}\n` +
        `*Shipping Status:* ${rawShipping || "N/A"}\n` +
        (trackingCode ? `*AWB Tracking:* ${trackingCode}\n` : "") +
        `*Amount:* ${amountStr}\n` +
        `*Customer:* ${customerName} (${rawCustomerPhone || "No phone"})\n` +
        `*Items:*\n${itemsStr}\n` +
        `*Address:* ${fullAddress}`;

      result.owner = await sendMetaTemplateWithFallback({
        to: formattedOwnerPhone,
        templateName: "admin_order_status_update",
        templateParameters: [
          { type: "text", text: toTemplateParam(shortOrderId) },
          { type: "text", text: toTemplateParam(copy.title) },
          { type: "text", text: toTemplateParam(effectiveOrderStatus) },
          { type: "text", text: toTemplateParam(rawShipping, "N/A") },
          { type: "text", text: toTemplateParam(trackingCode, "Not assigned") },
          { type: "text", text: toTemplateParam(amountStr) },
          { type: "text", text: toTemplateParam(`${customerName} (${rawCustomerPhone || "No phone"})`) },
          { type: "text", text: toTemplateParam(itemsStr) },
        ],
        fallbackText: ownerMessage,
        logContext: `OWNER STATUS ${statusKey}`,
        orderId,
        event: `OWNER_STATUS_${statusKey}`,
      });
    } else {
      result.owner = {
        attempted: false,
        success: false,
        error: "WHATSAPP_OWNER_PHONE is not configured",
      };
    }

    return result;
  } catch (error: unknown) {
    console.error("[WhatsApp Status Update Exception]:", error);
    return result;
  }
}


