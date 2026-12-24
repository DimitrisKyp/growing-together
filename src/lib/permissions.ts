// Who may do what in an event: the tables under "Permissions" in TODO.md, as code. No database and no clock, so
// tests/permissions.test.ts can check every case. Pages and actions must ask here; hiding a button is not a check.

export const EVENT_ACTIONS = [
  // Know that the event exists; see its details and contributors.
  "view",
  // Say whether they are coming.
  "answer",
  "leave",
  "viewChecklist",
  // Tasks that are hidden from the celebrants.
  "viewSurpriseTasks",
  // Add, tick and take tasks. Whoever can't see surprise tasks can't change those either.
  "changeChecklist",
  "useMainChat",
  "useBackstageChat",
  "viewGifts",
  // Costs that would give a surprise away. They must be left out of totals too.
  "viewSurpriseCosts",
  "viewExpenses",
  "usePhotos",
  "manageMembers",
  "removePhotos",
  "moderateMainChat",
  "moderateBackstageChat",
  // Complete, postpone or cancel.
  "changeStage",
  // The summary that is left after everything else was deleted.
  "viewHistory",
] as const;
export type EventAction = (typeof EVENT_ACTIONS)[number];

// How somebody relates to one event. The celebrants are the people it is for, whatever the occasion: one friend on their
// birthday, or a couple on their anniversary. `role` is null for outsiders, and that includes people who were invited but haven't
// accepted yet.
export type Viewer = { role: "admin" | "member" | null; isCelebrant: boolean };

export type EventState = {
  visibility: "secret" | "open";
  // "completed" is also the reveal of a secret event.
  stage: "planning" | "completed" | "cancelled" | "deleted";
  // From one day before the event until everything is deleted.
  albumOpen: boolean;
};

export function can(viewer: Viewer, action: EventAction, event: EventState): boolean {
  if (event.stage === "cancelled") return false;
  // Only completed events leave a summary, so there is no secret left in it.
  if (event.stage === "deleted") return action === "viewHistory" && (viewer.role !== null || viewer.isCelebrant);
  if (action === "viewHistory") return false;
  if (action === "usePhotos" && !event.albumOpen) return false;

  // Before anything about roles: being an admin must never show celebrants what is hidden from them.
  if (viewer.isCelebrant && isHiddenFromCelebrant(action, event)) return false;
  // After the reveal, the celebrants of a secret event may look, although they were never members.
  if (viewer.isCelebrant && event.visibility === "secret") return action === "view" || action === "usePhotos";

  if (viewer.role === null) return false;
  const isAdmin = viewer.role === "admin";
  switch (action) {
    // The event is for the celebrants, so they can't walk out on it.
    case "leave":
      return !viewer.isCelebrant && event.stage === "planning";
    case "answer":
    case "changeChecklist":
      return event.stage === "planning";
    case "view":
    case "viewChecklist":
    case "viewSurpriseTasks":
    case "usePhotos":
    case "useBackstageChat":
    case "viewGifts":
    case "viewSurpriseCosts":
      return true;
    // A secret event has only the backstage chat.
    case "useMainChat":
      return event.visibility === "open";
    // A celebrant sees them only when they organise the event themselves.
    case "viewExpenses":
      return !viewer.isCelebrant || isAdmin;
    case "manageMembers":
    case "removePhotos":
    case "moderateBackstageChat":
      return isAdmin;
    case "moderateMainChat":
      return isAdmin && event.visibility === "open";
    case "changeStage":
      return isAdmin && event.stage === "planning";
  }
}

function isHiddenFromCelebrant(action: EventAction, event: EventState): boolean {
  if (event.visibility === "secret" && event.stage !== "completed") return true;
  return ["useBackstageChat", "moderateBackstageChat", "viewGifts", "viewSurpriseCosts", "viewSurpriseTasks"].includes(action);
}
