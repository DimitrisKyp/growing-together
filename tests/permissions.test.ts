import { describe, expect, it } from "vitest";
import { can, EVENT_ACTIONS, type EventAction, type EventState, type Viewer } from "@/lib/permissions";

const ADMIN: Viewer = { role: "admin", isCelebrant: false };
const MEMBER: Viewer = { role: "member", isCelebrant: false };
const OUTSIDER: Viewer = { role: null, isCelebrant: false };

const event = (visibility: EventState["visibility"], stage: EventState["stage"], albumOpen = true): EventState => ({
  visibility,
  stage,
  albumOpen,
});
const allowed = (viewer: Viewer, state: EventState) => EVENT_ACTIONS.filter(action => can(viewer, action, state));

// Written out by hand from TODO.md, not worked out, so a mistake in the code can't repeat itself here.
const Y = true;
const n = false;

describe("people who are not the birthday person", () => {
  const table: Record<Exclude<EventAction, "viewHistory">, [admin: boolean, member: boolean, outsider: boolean]> = {
    view: [Y, Y, n],
    answer: [Y, Y, n],
    leave: [Y, Y, n],
    viewChecklist: [Y, Y, n],
    viewSurpriseTasks: [Y, Y, n],
    changeChecklist: [Y, Y, n],
    useMainChat: [Y, Y, n],
    useBackstageChat: [Y, Y, n],
    viewGifts: [Y, Y, n],
    viewSurpriseCosts: [Y, Y, n],
    viewExpenses: [Y, Y, n],
    usePhotos: [Y, Y, n],
    manageMembers: [Y, n, n],
    removePhotos: [Y, n, n],
    moderateMainChat: [Y, n, n],
    moderateBackstageChat: [Y, n, n],
    changeStage: [Y, n, n],
  };
  it.each(Object.entries(table))("%s", (action, expected) => {
    const answers = [ADMIN, MEMBER, OUTSIDER].map(viewer => can(viewer, action as EventAction, event("open", "planning")));
    expect(answers).toEqual(expected);
  });

  it("have the same rights in a secret event, which has no main chat", () => {
    for (const viewer of [ADMIN, MEMBER, OUTSIDER]) {
      const open = allowed(viewer, event("open", "planning"));
      const withoutMainChat = open.filter(action => action !== "useMainChat" && action !== "moderateMainChat");
      expect(allowed(viewer, event("secret", "planning"))).toEqual(withoutMainChat);
    }
  });
});

describe("the birthday person", () => {
  const columns: [Viewer, EventState][] = [
    [{ role: null, isCelebrant: true }, event("secret", "planning")],
    [{ role: null, isCelebrant: true }, event("secret", "completed")],
    [{ role: "member", isCelebrant: true }, event("open", "planning")],
    [{ role: "admin", isCelebrant: true }, event("open", "planning")],
  ];
  type Row = [secretBefore: boolean, secretAfter: boolean, open: boolean, selfOrganised: boolean];
  const table: Record<Exclude<EventAction, "viewHistory">, Row> = {
    view: [n, Y, Y, Y],
    answer: [n, n, Y, Y],
    leave: [n, n, n, n],
    viewChecklist: [n, n, Y, Y],
    viewSurpriseTasks: [n, n, n, n],
    changeChecklist: [n, n, Y, Y],
    useMainChat: [n, n, Y, Y],
    useBackstageChat: [n, n, n, n],
    viewGifts: [n, n, n, n],
    viewSurpriseCosts: [n, n, n, n],
    viewExpenses: [n, n, n, Y],
    usePhotos: [n, Y, Y, Y],
    manageMembers: [n, n, n, Y],
    removePhotos: [n, n, n, Y],
    moderateMainChat: [n, n, n, Y],
    moderateBackstageChat: [n, n, n, n],
    changeStage: [n, n, n, Y],
  };
  it.each(Object.entries(table))("%s", (action, expected) => {
    expect(columns.map(([viewer, state]) => can(viewer, action as EventAction, state))).toEqual(expected);
  });
});

describe("whatever the combination", () => {
  const viewers = (["admin", "member", null] as const).flatMap(role => [true, false].map(isCelebrant => ({ role, isCelebrant })));
  const states = (["secret", "open"] as const).flatMap(visibility =>
    (["planning", "completed", "cancelled", "deleted"] as const).flatMap(stage =>
      [true, false].map(albumOpen => event(visibility, stage, albumOpen)),
    ),
  );
  const all = viewers.flatMap(viewer => states.map(state => ({ viewer, state })));

  it("a secret event stays secret from the birthday person until the reveal, even if they were wrongly made an admin", () => {
    for (const { viewer, state } of all) {
      if (viewer.isCelebrant && state.visibility === "secret" && state.stage === "planning") expect(allowed(viewer, state)).toEqual([]);
    }
  });

  it("the birthday person never gets to gifts, surprise costs, surprise tasks or the backstage chat", () => {
    const hidden: EventAction[] = ["viewGifts", "viewSurpriseCosts", "viewSurpriseTasks", "useBackstageChat", "moderateBackstageChat"];
    for (const { viewer, state } of all) {
      if (viewer.isCelebrant) for (const action of hidden) expect(can(viewer, action, state)).toBe(false);
    }
  });

  it("an outsider gets nothing, at any stage", () => {
    for (const { state } of all) expect(allowed(OUTSIDER, state)).toEqual([]);
  });

  it("nobody who can't see an event can do anything else in it", () => {
    for (const { viewer, state } of all) {
      if (state.stage !== "deleted" && !can(viewer, "view", state)) expect(allowed(viewer, state)).toEqual([]);
    }
  });

  it("photos need an open album, and completed events can't be planned, completed, postponed or cancelled", () => {
    for (const { viewer, state } of all) {
      if (!state.albumOpen) expect(can(viewer, "usePhotos", state)).toBe(false);
      if (state.stage === "planning") continue;
      for (const action of ["changeStage", "answer", "leave", "changeChecklist"] as const) expect(can(viewer, action, state)).toBe(false);
    }
  });

  it("a cancelled event is gone, and a deleted one leaves only its history to those who took part", () => {
    for (const { viewer, state } of all) {
      if (state.stage === "cancelled") expect(allowed(viewer, state)).toEqual([]);
      if (state.stage === "deleted") expect(allowed(viewer, state)).toEqual(viewer.role || viewer.isCelebrant ? ["viewHistory"] : []);
    }
  });
});
