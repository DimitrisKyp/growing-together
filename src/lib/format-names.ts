// "Ann, Bob and you", in any language.
export function formatNames(locale: string, people: { name: string; isMe: boolean }[], you: string): string {
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(people.map(person => (person.isMe ? you : person.name)));
}
