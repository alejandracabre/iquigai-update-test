import { sendNotification, setVapidDetails } from "web-push";
import { crmConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { loadDue } from "@/lib/due";
import { loadGeneralSettings } from "@/lib/general-settings";
import { dueDigestText, loadPipelineSettings } from "@/lib/pipeline-settings";

type PushPayload = { title: string; body: string; url: string };

function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: process.env.VAPID_SUBJECT || crmConfig().ownerSiteUrl || crmConfig().publicUrl,
  };
}

export function pushConfigured(): boolean {
  return vapid() !== null;
}

export async function sendPush(payload: PushPayload): Promise<number> {
  const keys = vapid();
  if (!keys) return 0;
  setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  // Only browsers I turned on in Settings. A push never goes to anyone else.
  const subscriptions = await db.pushSubscription.findMany();
  const body = JSON.stringify(payload);
  let sent = 0;
  for (const subscription of subscriptions) {
    try {
      await sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        body,
      );
      sent += 1;
    } catch (error) {
      const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
      if (status === 404 || status === 410) {
        await db.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
      }
    }
  }
  return sent;
}

export async function sendMorningDigest(now = new Date()) {
  const notifications = await db.notificationSetting.findUnique({ where: { id: 1 } });
  if (!notifications?.morningDigest) return { sent: 0, skipped: "off" };
  if (!pushConfigured()) return { sent: 0, skipped: "config" };
  const [due, pipelines, general] = await Promise.all([loadDue(now), loadPipelineSettings(), loadGeneralSettings()]);
  const visible = due.items.filter((item) => item.bucket === "overdue" || item.bucket === "today");
  const count = visible.length;
  if (count === 0) return { sent: 0, skipped: "none" };
  const sent = await sendPush({
    title: general.name,
    body: dueDigestText(count, visible.map((item) => item.pipeline), pipelines),
    url: "/crm/today",
  });
  return { sent, skipped: null };
}

export async function pushInterviewOrReply(body: string, url = "/crm/today") {
  const settings = await db.notificationSetting.findUnique({ where: { id: 1 } });
  if (!settings?.interviewAlerts) return 0;
  return sendPush({ title: (await loadGeneralSettings()).name, body, url });
}
