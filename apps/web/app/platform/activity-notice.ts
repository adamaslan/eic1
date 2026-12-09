/**
 * Content-free activity notice. The notice is one fixed string. It carries no names, counts, message text,
 * handles, ids or timestamps, so nothing a notice shows can reveal what someone sent or who sent it.
 *
 * Opt-in, off by default. This module has no delivery channel: it does not store the choice, does not call
 * the network, and does not register a push or email sender. Chat already states there are no push
 * notifications. Any delivery path needs its own purpose-registry row and review before it is wired.
 */
export const ACTIVITY_NOTICE_DEFAULT = false;

export interface ActivityNotice {
  readonly title: string;
  readonly body: string;
}

const NOTICE: ActivityNotice = Object.freeze({
  title: "EIC",
  body: "You have new activity. Open EIC to see it.",
});

/** The notice when the owner has opted in, otherwise null. Takes no arguments that could carry content. */
export function activityNotice(optedIn: boolean = ACTIVITY_NOTICE_DEFAULT): ActivityNotice | null {
  return optedIn === true ? { ...NOTICE } : null;
}
