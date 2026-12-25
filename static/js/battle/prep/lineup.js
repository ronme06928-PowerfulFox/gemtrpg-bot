/** 遭遇の敵の並び。先頭（番号0）がボスの枠。seat = { key, unit_id, pattern_id, profile }。 */

export const MAX = 10;
let serial = 0;
const seat = ({ unit_id, pattern_id = null, profile = null }) => (
    { key: `foe${++serial}`, unit_id, pattern_id, profile: structuredClone(profile) });

export const toSeats = rows => rows.map(seat);
/** 保存の返事を取り込む。顔ぶれと順が同じなら、駒を作り直さない。 */
export const sync = (seats, rows) => (
    seats.map(row => row.unit_id).join() === rows.map(row => row.unit_id).join()
        ? seats.map((row, index) => Object.assign(row, rows[index])) : toSeats(rows));
export const toLineup = seats => seats.map(({ unit_id, pattern_id, profile }) => ({ unit_id, pattern_id, profile }));

export const patternOf = (seat, unit) => unit.patterns?.find(row => row.id === (seat.pattern_id ?? unit.default_pattern_id));
export const profileOf = (seat, unit) => seat.profile ?? patternOf(seat, unit)?.profile ?? null;

const indexOf = (line, key) => line.seats.findIndex(row => row.key === key);

export function swap(line, first, second) {
    const i = indexOf(line, first), j = indexOf(line, second);
    [line.seats[i], line.seats[j]] = [line.seats[j], line.seats[i]];
}

export function crown(line, key) {
    if (line.boss && indexOf(line, key) === 0) line.boss = false;
    else {
        swap(line, line.seats[0].key, key);
        line.boss = true;
    }
}

/** 同じユニットの後ろへ1体足す。上限なら false。 */
export function add(line, unit_id) {
    if (line.seats.length >= MAX) return false;
    const last = line.seats.findLastIndex(row => row.unit_id === unit_id);
    line.seats.splice(last < 0 ? line.seats.length : last + 1, 0, seat({ unit_id }));
    return true;
}

export function remove(line, key) {
    const index = indexOf(line, key);
    line.seats.splice(index, 1);
    if (index === 0) line.boss = false;
}

/** 1体の行動を、同じユニットの全員へ写す。 */
export function spread(line, key) {
    const { unit_id, pattern_id, profile } = line.seats[indexOf(line, key)];
    for (const row of line.seats) {
        if (row.unit_id === unit_id) Object.assign(row, { pattern_id, profile: structuredClone(profile) });
    }
}
