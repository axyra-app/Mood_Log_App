interface FilterableEntry {
  title: string;
  content: string;
  tags: string[];
  date: Date;
}

interface JournalFilters {
  text: string;
  tag: string;
  day: string;
}

// Ignore Spanish vowel accents without treating ñ as n.
export const normalizeJournalText = (value: string) =>
  value.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0301\u0308]/g, '').normalize('NFC');

export const journalDayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const filterJournalEntries = <T extends FilterableEntry>(entries: T[], filters: JournalFilters): T[] => {
  const text = normalizeJournalText(filters.text);
  const tag = normalizeJournalText(filters.tag);

  return entries.filter(entry => {
    if (filters.day && journalDayKey(entry.date) !== filters.day) return false;
    const tags = entry.tags.map(normalizeJournalText);
    if (tag && !tags.includes(tag)) return false;
    return !text || [entry.title, entry.content, ...tags].some(value => normalizeJournalText(value).includes(text));
  });
};

export const availableJournalTags = (entries: FilterableEntry[]) => {
  const labels = new Map<string, string>();
  for (const entry of entries) {
    for (const tag of entry.tags) {
      const key = normalizeJournalText(tag);
      if (key && !labels.has(key)) labels.set(key, tag.trim());
    }
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b, 'es'));
};
