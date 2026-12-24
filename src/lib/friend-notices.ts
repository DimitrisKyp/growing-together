// What the Friends page can say after a button was pressed, as ?notice=... in its address.
export const FRIEND_NOTICES = ["removed", "blocked", "unblocked", "cancelled", "resent", "tooMany", "gone"] as const;
export type FriendNotice = (typeof FRIEND_NOTICES)[number];

export function isFriendNotice(value: unknown): value is FriendNotice {
  return FRIEND_NOTICES.some(notice => notice === value);
}
