import "server-only";
import { db } from "@/db";
import { env } from "./env";
import * as rateLimit from "./rate-limit";

// For Server Actions, which may not use the database themselves.
export const countInvitation = (userId: string, email: string) => rateLimit.countInvitation(db, env.BETTER_AUTH_SECRET, userId, email);
export const countEventInvitation = (userId: string) => rateLimit.countEventInvitation(db, env.BETTER_AUTH_SECRET, userId);
export const countEventChange = (userId: string) => rateLimit.countEventChange(db, env.BETTER_AUTH_SECRET, userId);
export const countEventInvitationMessage = (userId: string) => rateLimit.countEventInvitationMessage(db, env.BETTER_AUTH_SECRET, userId);
export const countJobAlert = (job: string) => rateLimit.countJobAlert(db, env.BETTER_AUTH_SECRET, job);
export const countTestPush = (userId: string) => rateLimit.countTestPush(db, env.BETTER_AUTH_SECRET, userId);
