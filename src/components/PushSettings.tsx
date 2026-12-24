"use client";

import { useEffect, useState } from "react";
import { deletePushAction, savePushAction, testPushAction } from "@/lib/push-actions";
import { registerServiceWorker } from "@/lib/service-worker";

type Status = "loading" | "on" | "off" | "denied" | "needsInstall" | "unsupported";
type Props = {
  locale: string;
  publicKey: string;
  // The address our server has for this session, if any.
  savedEndpoint: string | null;
  text: Record<
    | "loading"
    | "on"
    | "off"
    | "denied"
    | "unsupported"
    | "turnOn"
    | "turnOff"
    | "test"
    | "working"
    | "sent"
    | "failed"
    | "tooMany"
    | "turnOnFailed"
    | "installTitle"
    | "installWhy"
    | "installAfter",
    string
  > & { installSteps: string[] };
};

// An iPad says it is a Mac, but no Mac has a touch screen.
const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

async function readStatus(savedEndpoint: string | null): Promise<Status> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    // On an iPhone, only an app on the home screen has PushManager.
    return isAppleMobile() && !window.matchMedia("(display-mode: standalone)").matches ? "needsInstall" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  const subscription = await (await registerServiceWorker()).pushManager.getSubscription();
  // Both sides have to agree. After signing out and in again, the browser still has one but our server doesn't.
  return subscription && subscription.endpoint === savedEndpoint ? "on" : "off";
}

export function PushSettings({ locale, publicKey, savedEndpoint, text }: Props) {
  const [status, setStatus] = useState<Status>("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    readStatus(savedEndpoint)
      .catch((): Status => "unsupported")
      .then(next => current && setStatus(next));
    return () => {
      current = false;
    };
  }, [savedEndpoint]);

  async function run(action: () => Promise<string>, whenItFails: string) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await action());
    } catch {
      setMessage(whenItFails);
    }
    setBusy(false);
  }

  const turnOn = () =>
    run(async () => {
      // Browsers only allow this question right after a click.
      const permission = await Notification.requestPermission();
      if (permission === "denied") setStatus("denied");
      if (permission !== "granted") return "";
      await registerServiceWorker();
      const { pushManager } = await navigator.serviceWorker.ready;
      // An old one may belong to other keys, and then a new one is refused.
      await (await pushManager.getSubscription())?.unsubscribe();
      const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      if (!(await savePushAction(subscription.toJSON()))) {
        await subscription.unsubscribe();
        return text.turnOnFailed;
      }
      setStatus("on");
      return "";
    }, text.turnOnFailed);

  const turnOff = () =>
    run(async () => {
      // Our server first: it is what decides whether anything is sent.
      await deletePushAction();
      setStatus("off");
      await (await (await registerServiceWorker()).pushManager.getSubscription())?.unsubscribe();
      return "";
    }, text.failed);

  const test = () => run(async () => text[await testPushAction(locale)], text.failed);

  if (status === "needsInstall") {
    return (
      <div className="rounded-2xl border border-border bg-surface p-5">
        <h3 className="font-bold">{text.installTitle}</h3>
        <p className="mt-1">{text.installWhy}</p>
        <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5">
          {text.installSteps.map(step => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-muted">{text.installAfter}</p>
      </div>
    );
  }

  const button = "min-h-11 rounded-lg px-5 font-bold disabled:opacity-70";
  return (
    <div className="flex flex-col gap-3">
      {/* Screen readers announce every change in here. */}
      <div role="status">
        <p>{text[status]}</p>
        {(busy || message) && <p className="mt-2 font-bold">{busy ? text.working : message}</p>}
      </div>
      {(status === "off" || status === "on") && (
        <div className="flex flex-wrap gap-3">
          {/* One button for on and off, so the keyboard focus stays on it. */}
          <button
            type="button"
            onClick={status === "on" ? turnOff : turnOn}
            disabled={busy}
            className={`${button} ${status === "on" ? "border border-control" : "bg-accent text-on-accent"}`}
          >
            {status === "on" ? text.turnOff : text.turnOn}
          </button>
          {status === "on" && (
            <button type="button" onClick={test} disabled={busy} className={`${button} border border-control`}>
              {text.test}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
