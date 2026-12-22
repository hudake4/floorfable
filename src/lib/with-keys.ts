export type Keyed<Item> = { key: string; item: Item };

export function withKeys<Item>(items: readonly Item[], describe: (item: Item) => string): Keyed<Item>[] {
  const timesSeen = new Map<string, number>();
  return items.map((item) => {
    const description = describe(item);
    const repeat = timesSeen.get(description) ?? 0;
    timesSeen.set(description, repeat + 1);
    return { key: `${description}#${repeat}`, item };
  });
}
