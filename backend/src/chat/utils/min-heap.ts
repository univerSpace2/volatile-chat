export class MinHeap<T> {
  private readonly values: T[] = [];

  constructor(private readonly compare: (a: T, b: T) => number) {}

  get size(): number {
    return this.values.length;
  }

  peek(): T | undefined {
    return this.values[0];
  }

  push(value: T): void {
    this.values.push(value);
    this.bubbleUp(this.values.length - 1);
  }

  pop(): T | undefined {
    if (this.values.length === 0) {
      return undefined;
    }

    const min = this.values[0];
    const tail = this.values.pop();
    if (this.values.length > 0 && tail !== undefined) {
      this.values[0] = tail;
      this.bubbleDown(0);
    }

    return min;
  }

  private bubbleUp(index: number): void {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this.compare(this.values[current], this.values[parent]) >= 0) {
        break;
      }
      [this.values[current], this.values[parent]] = [this.values[parent], this.values[current]];
      current = parent;
    }
  }

  private bubbleDown(index: number): void {
    let current = index;
    const length = this.values.length;

    while (true) {
      const left = current * 2 + 1;
      const right = current * 2 + 2;
      let next = current;

      if (left < length && this.compare(this.values[left], this.values[next]) < 0) {
        next = left;
      }
      if (right < length && this.compare(this.values[right], this.values[next]) < 0) {
        next = right;
      }
      if (next === current) {
        return;
      }

      [this.values[current], this.values[next]] = [this.values[next], this.values[current]];
      current = next;
    }
  }
}

