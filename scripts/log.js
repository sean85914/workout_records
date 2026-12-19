import {
    EXERCISES
} from "./exercises.js";

import {
    showToast
} from "./notice.js";

const $ = id => document.getElementById(id);
// 統一寫法：去頭尾空白、多個空白變一個、轉大寫
const normalize = name => name.trim().replace(/\s+/g, " ").toUpperCase();

// 使用到的 localStorage key 值
const KEYS = {
    // { 項目名稱: 用過幾次 }
    usage: "usage",
    // 本次訓練 [{ name, weight, reps, sets, unit } 或超級組 { superset: [{ name, weight, reps, unit }], sets }]
    entries: "entries",
    // entries 是哪天記的，YYYY-MM-DD
    entriesDate: "entriesDate",
};

// localStorage 只能存字串，所以用 JSON 轉換
const load = (key, fallback) => JSON.parse(localStorage.getItem(key)) ?? fallback;
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

let usage = load(KEYS.usage, {});
let entries = load(KEYS.entries, []);
const today = new Date().toLocaleDateString("sv");
const savedDate = load(KEYS.entriesDate);
if (entries.length && savedDate && savedDate !== today &&
        confirm(`${savedDate} 的紀錄未清空，要開始新訓練嗎？`)) {
    entries = [];
}
save(KEYS.entriesDate, today);

// 用過的 + 預設的，依使用次數排序 (次數相同維持預設清單的順序)
function showSuggestions() {
    const names = [...new Set([...Object.keys(usage), ...EXERCISES])];
    names.sort((a, b) => (usage[b] || 0) - (usage[a] || 0));
    $("names").replaceChildren(...names.map(name => new Option(name)));
}

function countUsage(name, delta) {
    usage[name] = (usage[name] || 0) + delta;
    if (usage[name] <= 0) delete usage[name];  // 打錯字的名稱 undo 後就會消失
    save(KEYS.usage, usage);
    showSuggestions();
}

// 進行中的超級組：最後一筆是超級組且還沒填幾輪 (sets 是 null)
function currentSuperset() {
    const last = entries[entries.length - 1];
    return last?.superset && last.sets === null ? last : null;
}

// 轉成 Strava description 的格式
function toText() {
    const lines = [];
    let previous = null;
    for (const e of entries) {
        if (e.superset) {
            lines.push("{");
            for (const s of e.superset) {
                let set = `${s.reps}${s.unit}`;
                if (s.weight) set = `${s.weight} ${set}`;
                if (s.comment) set += ` (${s.comment})`;
                lines.push(`    ${s.name} ${set}`);
            }
            lines.push(e.sets === null ? "}" : `} *${e.sets}`);
            previous = null;  // 超級組前後不合併
            continue;
        }
        let unit = e.unit;
        let set = e.sets > 1 ? `${e.reps}${unit}*${e.sets}` : `${e.reps}${unit}`;
        if (e.weight) set = `${e.weight} ${set}`;
        if (e.comment) set += ` (${e.comment})`;

        // 同一項目連續做就接在同一行 (自重不接，避免和重量混淆)
        if (previous && previous.name === e.name && previous.weight && e.weight &&
                previous.unit === e.unit) {
            if (previous.weight === e.weight) {
                // 相同重量，用+表示
                lines[lines.length - 1] += `+${e.reps}${unit}*${e.sets}`;
            } else {
                lines[lines.length - 1] += ` ${set}`;
            }
        } else {
            lines.push(`${e.name} ${set}`);
        }
        previous = e;
    }
    return lines.join("\n");
}

// entries 有變動時呼叫：存起來並更新畫面
function update() {
    save(KEYS.entries, entries);
    $("output").value = toText();

    // 依目前是否在超級組模式切換畫面
    const superset = currentSuperset();
    $("form").classList.toggle("superset", Boolean(superset));
    $("superset").textContent = superset ? `結束超級組 (${superset.superset.length})` : "{ } 超級組";
    $("setsLabel").textContent = superset ? "幾輪 (結束時填)" : "幾組";
    $("sets").required = !superset;
    $("totalSet").innerText = entries.reduce((acc, entry) => acc + (entry.sets || 0), 0);
}

$("form").onsubmit = event => {
    event.preventDefault();  // 不要讓表單重新整理頁面
    const name = normalize($("exercise").value);
    const superset = currentSuperset();
    if (superset) {
        superset.superset.push({
            name,
            weight: $("weight").value,
            reps: Number($("reps").value),
            unit: $("unit").value,
            comment: normalize($("comment").value.trim()),
        });
    } else {
        entries.push({
            name,
            weight: $("weight").value,
            reps: Number($("reps").value),
            sets: Number($("sets").value),
            unit: $("unit").value,
            comment: normalize($("comment").value.trim()),
        });
    }
    countUsage(name, 1);
    $("exercise").value = name;  // 顯示統一後的寫法，方便接著做下一組
    update();
};

$("exercise").onchange = () => {
    $("weight").value = "";
    $("reps").value = "";
    $("sets").value = "";
    $("comment").value = "";
    $("unit").value = "";
};
$("clearExercise").onclick = () => {
    $("exercise").value = "";
    $("exercise").dispatchEvent(new Event("change"));
    $("exercise").focus();  // 直接打字或從建議清單選新的項目
};
$("copy").onclick = async () => {
    try {
        // 非安全連線，無法使用 navigator.clipboard；改用 document.execCommand("copy")
        if (navigator.clipboard) {
            await navigator.clipboard.writeText($("output").value);
        } else {
            $("output").select();
            if (!document.execCommand("copy")) throw new Error("copy failed");
        }
        showToast("已複製", "success");
    } catch {
        showToast("複製失敗，請手動複製", "error");
    }
};
$("superset").onclick = () => {
    const superset = currentSuperset();
    if (!superset) {
        entries.push({ superset: [], sets: null });
    } else if (superset.superset.length === 0) {
        entries.pop();  // 沒加任何動作就結束，等於取消
    } else {
        const rounds = Number($("sets").value);
        if (!rounds) {
            showToast("請輸入幾輪", "error");
            $("sets").focus();
            return;
        }
        if (superset.superset.length === 1) {
            // 只有一個動作就當一般動作，不輸出 { }
            entries[entries.length - 1] = { ...superset.superset[0], sets: rounds };
        } else {
            superset.sets = rounds;
        }
    }
    update();
};
$("undo").onclick = () => {
    const superset = currentSuperset();
    // 超級組進行中：先刪超級組裡的最後一個動作，空了再取消超級組
    const removed = superset?.superset.length ? superset.superset.pop() : entries.pop();
    for (const e of removed?.superset || (removed ? [removed] : [])) {
        countUsage(e.name, -1);
    }
    update();
};
$("clear").onclick = () => {
    if (confirm("清空本次訓練？")) { entries = []; update(); }
};

showSuggestions();
update();
