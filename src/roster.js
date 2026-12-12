import { horses } from "./data.js";

// Each colour keeps its gate and running style. A unique ID follows the horse
// across meets, independently of the six positions used by the race renderer.
const newcomers = [
  ["烈日先鋒", "Solar Charge", "#582d24", "葉朗軒", 4, 93, 90, 74, 74, 1.12],
  ["海風奏鳴", "Sea Sonata", "#9e7356", "黎穎欣", 5, 85, 84, 86, 78, 1.23],
  ["金桂滿堂", "Golden Laurel", "#56362c", "徐景明", 4, 73, 79, 93, 95, 1.18],
  ["竹林快線", "Bamboo Express", "#ad7445", "簡嘉俊", 3, 89, 93, 75, 69, 1.29],
  ["暮色星河", "Evening Star", "#3d302a", "何洛晴", 6, 65, 72, 98, 94, 1.06],
  ["白浪千帆", "Silver Sail", "#bbb1a0", "施俊文", 5, 86, 77, 91, 81, 0.99],
  ["濠江火箭", "Harbour Rocket", "#c78c55", "羅文軒", 3, 99, 95, 64, 66, 1.01],
  ["深海迴響", "Ocean Echo", "#3e3331", "黃浩正", 5, 80, 88, 79, 86, 0.97],
  ["琥珀之光", "Amber Light", "#a75931", "方穎怡", 4, 71, 81, 90, 96, 1.25],
  ["春雷一響", "Spring Thunder", "#766a61", "李卓然", 4, 92, 92, 76, 74, 1.12],
  ["幻紫星塵", "Violet Dust", "#8b5434", "林思齊", 5, 67, 76, 97, 91, 1.33],
  ["霜雪飛鷹", "Snow Falcon", "#d3c9b9", "梁凱欣", 4, 84, 82, 82, 87, 1.28],
  ["赤霞破曉", "Ruby Dawn", "#83402a", "羅天朗", 6, 92, 89, 81, 70, 1.16],
  ["浪尖舞者", "Wave Dancer", "#b39980", "陳珈穎", 3, 82, 87, 87, 79, 1.08],
  ["晨星逐月", "Morning Chase", "#926440", "高健文", 5, 68, 76, 98, 93, 1.30],
  ["青峰快馬", "Jade Peak", "#553022", "王曉峰", 3, 94, 96, 70, 69, 1.04],
  ["夜幕追風", "Night Pursuit", "#c3b2a2", "余芷晴", 4, 64, 75, 93, 99, 1.17],
  ["銀翼遠航", "Silver Wing", "#382a27", "周樂軒", 6, 79, 80, 93, 86, 1.31],
];

export const roster = horses.concat(newcomers.map(([name, en, coat, jockey, age, gate, burst, stamina, kick, strength], i) => ({
  ...horses[i % horses.length], name, en, coat, strength, profile: { jockey, age, gate, burst, stamina, kick },
})));

const fields = new WeakMap();
export function fieldOf(race) {
  if (!race?.field) return horses;
  if (!fields.has(race.field)) fields.set(race.field, race.field.map(id => roster[id]));
  return fields.get(race.field);
}
export const runnerId = (race, runner) => race.field?.[runner] ?? runner;
export const startsFor = (history, race, runner) => {
  const id = runnerId(race, runner);
  return history.filter(result => runnerId(result, runner) === id);
};

// Four meetings per block. Each family supplies one runner per day and every
// horse gets exactly three meetings against different opponents in 12 days.
const draws = [[0, 1, 2, 3, 0, 2], [1, 3, 0, 2, 1, 0], [3, 1, 2, 0, 2, 3]];
export function seasonField(day, seasonNumber = 1) {
  const draw = draws[Math.floor((day - 1) / 4)];
  return draw.map((shift, lane) => lane + horses.length * ((shift + day - 1 + seasonNumber - 1) % 4));
}
