import { describe, expect, it } from "vitest";
import { isPushEndpoint } from "@/lib/notifications/push-hosts";

describe("endereço de push", () => {
  it.each(["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-by3p.notify.windows.com/w/?token=x", "https://web.push.apple.com/QX"])("aceita %s", (u) => expect(isPushEndpoint(u)).toBe(true));
  it.each(["http://fcm.googleapis.com/x", "https://169.254.169.254/latest", "https://localhost/x", "https://fcm.googleapis.com.evil.com/x", "https://evil.com/fcm.googleapis.com",
    "https://evilnotify.windows.com/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com@10.0.0.1/x", "file:///etc/passwd", "x"])("recusa %s", (u) => expect(isPushEndpoint(u)).toBe(false));
});
