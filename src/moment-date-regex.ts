import { moment } from "obsidian";
import { DEFAULT_DATE_FORMAT, DATE_REGEX } from "./constants";

type MomentFormatter = (date: Date) => { format: (format: string) => string };

export default class MomentDateRegex {
  replace(input: string): string {
    // Use a fresh RegExp instance so global lastIndex never leaks across calls.
    const dateRegex = new RegExp(DATE_REGEX.source, DATE_REGEX.flags);
    const matches = [...input.matchAll(dateRegex)];
    if (matches.length === 0) {
      return input;
    }

    const now = new Date();
    const formattedDates: [string, string][] = matches.map((m) => {
      const dateFormat = m.groups?.date ? m.groups.date : DEFAULT_DATE_FORMAT;
      return [m.groups?.target ?? "", this.getMoment(now, dateFormat)];
    });

    let output = input;
    formattedDates.forEach(([target, formatted]) => {
      output = output.replace(target, formatted);
    });
    return output;
  }

  getMoment(now: Date, dateFormat: string): string {
    const format = moment as unknown as MomentFormatter;
    return format(now).format(dateFormat);
  }
}
