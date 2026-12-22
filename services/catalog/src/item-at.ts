export function itemAt<Item>(items: readonly Item[], index: number): Item {
  const item = items.at(index);
  if (item === undefined) {
    throw new RangeError(`There is no item at ${index} in a list of ${items.length}.`);
  }
  return item;
}
