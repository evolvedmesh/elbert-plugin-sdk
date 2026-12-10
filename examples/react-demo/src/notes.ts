/** The notes the Elbert-components page and the sheet share, kept in the plugin's storage. */
export async function loadNotes(): Promise<string[]> {
  return (await elbert.storage.get<string[]>('notes')) ?? [];
}

export async function saveNotes(notes: string[]): Promise<void> {
  await elbert.storage.set('notes', notes);
}
