/** Input history management with arrow key navigation */
export class InputHistory {
  private history: string[] = [];
  private index = -1;
  private tempInput = '';

  add(input: string): void {
    if (!input.trim()) return;
    // Avoid duplicates at the end
    if (this.history[this.history.length - 1] === input) return;
    this.history.push(input);
    this.index = -1;
  }

  up(currentInput: string): string {
    if (this.index === -1) {
      this.tempInput = currentInput;
    }
    if (this.index < this.history.length - 1) {
      this.index++;
      return this.history[this.history.length - 1 - this.index] ?? this.tempInput;
    }
    return this.history[0] || currentInput;
  }

  down(): string {
    if (this.index <= 0) {
      this.index = -1;
      return this.tempInput;
    }
    this.index--;
    return this.history[this.history.length - 1 - this.index] ?? this.tempInput;
  }

  getHistory(): string[] {
    return [...this.history];
  }
}
