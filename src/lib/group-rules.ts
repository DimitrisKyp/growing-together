// What a valid group is. No server code here, so it can be tested and shared.
import { z } from "zod";

export const GROUP_NAME_MAX_LENGTH = 40;
export const MAX_GROUPS = 30;

const name = z.string().trim().min(1).max(GROUP_NAME_MAX_LENGTH);
export const newGroupInput = z.object({ name });
export const groupInput = z.object({ name, members: z.array(z.uuid()).max(1000) });
