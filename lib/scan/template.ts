// Locate the ruled Applicants Form inside either a cropped image or a full page.
export type Raster = { data: Uint8ClampedArray; width: number; height: number };
type Box = { x: number; y: number; width: number; height: number };
type Line = { y: number; left: number; right: number };
export class GridNotFound extends Error {}
export function splitTemplate(image: Raster) {
  const { width, height, data } = image;
  const ink = (x: number, y: number) => data[4 * (y * width + x)] < 180;
  const rules: Line[] = [];
  let previous = -3, start = 0;
  for (let y = 1; y < height - 1; y++) {
    let count = 0, left = width, right = 0;
    for (let x = 0; x < width; x++) {
      const index = 4 * (y * width + x);
      if (Math.min(data[index], data[index - width * 4], data[index + width * 4]) < 205) {
        count++;
        left = Math.min(left, x);
        right = x;
      }
    }
    if (count < width * 0.45 || count < (right - left) * 0.84) continue;
    if (y > previous + 1) {
      start = y;
      rules.push({ y, left, right });
    } else {
      rules[rules.length - 1].y = Math.round((start + y) / 2);
    }
    previous = y;
  }
  for (let i = 0; i + 9 < rules.length; i++) {
    const lines = rules.slice(i, i + 10);
    const unit = (lines[9].y - lines[0].y) / 10;
    const left = lines[0].left, span = lines[0].right - left;
    if (unit < 6 || lines.slice(1).some((line, n) => {
      const target = unit * (n === 6 ? 2 : 1);
      return Math.abs(line.y - lines[n].y - target) > unit * 0.35 ||
        Math.abs(line.left - left) > span * 0.04;
    })) continue;
    function cell(row: number, start: number, end: number): Box | null {
      const x0 = Math.round(left + start * span), x1 = Math.floor(left + end * span);
      const y0 = lines[row].y + Math.max(3, Math.round(unit * 0.13));
      const y1 = lines[row + 1].y - Math.max(0, Math.floor(unit * 0.02));
      let xMin = x1, xMax = x0, yMin = y1, yMax = y0, pixels = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (data[4 * (y * width + x)] >= 150) continue;
        pixels++;
        xMin = Math.min(x, xMin); xMax = Math.max(x, xMax);
        yMin = Math.min(y, yMin); yMax = Math.max(y, yMax);
      }
      if (pixels < Math.max(4, unit * unit * 0.009)) return null;
      return { x: xMin, y: yMin, width: xMax - xMin + 1, height: yMax - yMin + 1 };
    }
    // Only interior ink counts; an empty square's outline is printed on every form.
    const marked = (center: number) => {
      const cx = Math.round(left + center * span), cy = Math.round(lines[8].y + unit * 0.55);
      let dark = 0, total = 0;
      for (let dy = -Math.round(unit * 0.08); dy <= Math.round(unit * 0.08); dy++) {
        for (let dx = -Math.round(unit * 0.06); dx <= Math.round(unit * 0.06); dx++) {
          total++; if (ink(cx + dx, cy + dy)) dark++;
        }
      }
      return dark / total > 0.22;
    };
    const male = marked(0.228), female = marked(0.405);
    return { cells: {
      first_name: cell(1, .216, .99), middle_name: cell(2, .216, .99), last_name: cell(3, .216, .99),
      contact_number: cell(4, .216, .99), barangay: cell(5, .216, .99), complete_address: cell(6, .216, .99),
      month: cell(7, .345, .465), day: cell(7, .607, .728), year: cell(7, .872, .99),
    }, gender: male === female ? "" : male ? "Male" : "Female" };
  }
  throw new GridNotFound("Could not locate the Applicants Form grid. Check that the printed side faces the glass and all table borders are visible.");
}

export function cropLine(image: Raster, box: Box, margin = .18): Raster {
  const pad = Math.max(1, Math.round(box.height * margin));
  const width = box.width + 2 * pad, height = box.height + 2 * pad;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < box.height; y++) {
    const offset = ((box.y + y) * image.width + box.x) * 4;
    data.set(image.data.subarray(offset, offset + box.width * 4), ((y + pad) * width + pad) * 4);
  }
  return { data, width, height };
}
