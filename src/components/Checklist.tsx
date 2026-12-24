import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { TASK_TITLE_MAX_LENGTH } from "@/lib/event-rules";
import { addTaskAction, claimTaskAction, deleteTaskAction, releaseTaskAction, setTaskDoneAction } from "@/lib/event-task-actions";
import type { getChecklist } from "@/lib/event-tasks";
import { ActionButton } from "./ActionButton";
import { FocusedNotice } from "./FocusedNotice";
import { TaskCheckbox } from "./TaskCheckbox";
import { TaskForm } from "./TaskForm";

type Props = {
  locale: Locale;
  eventId: string;
  checklist: NonNullable<Awaited<ReturnType<typeof getChecklist>>>;
  // The celebrants, as one text.
  names: string;
  // The id of the task that was just deleted. A new one each time, so every deletion is announced.
  deleted?: string;
};

export async function Checklist({ locale, eventId, checklist: { tasks, canChange, canHide }, names, deleted }: Props) {
  const t = await getTranslations({ locale, namespace: "Checklist" });
  const done = tasks.filter(task => task.done).length;

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-xl font-bold">{t("title")}</h2>
        <p className="text-sm text-muted">{tasks.length > 0 ? t("progress", { done, total: tasks.length }) : t("empty")}</p>
      </div>
      {deleted && !tasks.some(task => task.id === deleted) && <FocusedNotice key={deleted}>{t("deleted")}</FocusedNotice>}
      {tasks.length > 0 && (
        <ul className="flex flex-col gap-2">
          {tasks.map(task => {
            const hidden = { locale, eventId, id: task.id };
            const { assignee } = task;
            return (
              <li key={task.id} className="rounded-lg border border-border bg-surface px-3 py-1">
                <TaskCheckbox action={setTaskDoneAction} hidden={hidden} title={task.title} done={task.done} disabled={!canChange} />
                {(assignee || task.isHidden) && (
                  <p className="pb-2 pl-8 text-sm wrap-anywhere text-muted">
                    {[
                      assignee && (assignee.isMe ? t("mine") : t("assignee", { name: assignee.name })),
                      task.isHidden && t("hiddenFrom", { names }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {canChange && ((!task.done && (!assignee || assignee.isMe)) || task.canDelete) && (
                  <div className="flex flex-wrap items-center gap-3 pb-2 pl-8">
                    {!task.done && !assignee && (
                      <ActionButton action={claimTaskAction} hidden={hidden} label={t("claimLabel", { title: task.title })}>
                        {t("claim")}
                      </ActionButton>
                    )}
                    {!task.done && assignee?.isMe && (
                      <ActionButton action={releaseTaskAction} hidden={hidden} label={t("releaseLabel", { title: task.title })}>
                        {t("release")}
                      </ActionButton>
                    )}
                    {task.canDelete && (
                      <details>
                        <summary aria-label={t("deleteLabel", { title: task.title })} className="min-h-6 cursor-pointer text-sm text-muted">
                          {t("delete")}
                        </summary>
                        <div className="mt-2">
                          <ActionButton action={deleteTaskAction} hidden={hidden} danger>
                            {t("deleteConfirm")}
                          </ActionButton>
                        </div>
                      </details>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canChange && (
        <TaskForm
          action={addTaskAction}
          hidden={{ locale, eventId }}
          titleMaxLength={TASK_TITLE_MAX_LENGTH}
          text={{ title: t("newTask"), submit: t("add"), pending: t("adding"), hide: canHide ? t("hide", { names }) : undefined }}
        />
      )}
    </section>
  );
}
