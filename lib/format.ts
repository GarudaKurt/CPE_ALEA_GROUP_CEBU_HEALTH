export const number = (value: number) => value.toLocaleString("en-PH");
export function dateTime(value: string | null) {
  return value
    ? new Date(value).toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
}
export function dateKey(value: string) {
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 10);
}
export function dateInput(value: string) {
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16);
}
export function inputToIso(value: string) {
  return value ? new Date(`${value}+08:00`).toISOString() : "";
}
