export async function inTurn<Item, Result>(
  items: Iterable<Item>,
  work: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  for await (const result of oneByOne(items, work)) {
    results.push(result);
  }
  return results;
}

async function* oneByOne<Item, Result>(
  items: Iterable<Item>,
  work: (item: Item) => Promise<Result>,
): AsyncGenerator<Awaited<Result>> {
  for (const item of items) {
    yield work(item);
  }
}
