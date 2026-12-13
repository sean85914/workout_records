import {
    EXERCISES
} from "./exercises.js";

const $ = id => document.getElementById(id);

// localStorage 只能存字串，所以用 JSON 轉換
let usage = JSON.parse(localStorage.getItem("usage")) || {};  // 每個項目用過幾次
let entries = JSON.parse(localStorage.getItem("entries")) || [];  // 本次訓練

// 統一寫法：去頭尾空白、多個空白變一個、轉大寫
const normalize = name => name.trim().replace(/\s+/g, " ").toUpperCase();

// 用過的 + 預設的，依使用次數排序 (次數相同維持預設清單的順序)
function showSuggestions() {
    const names = [...new Set([...Object.keys(usage), ...EXERCISES])];
    names.sort((a, b) => (usage[b] || 0) - (usage[a] || 0));
    $("names").replaceChildren(...names.map(name => new Option(name)));
}

function countUsage(name, delta) {
    usage[name] = (usage[name] || 0) + delta;
    if (usage[name] <= 0) delete usage[name];  // 打錯字的名稱 undo 後就會消失
    localStorage.setItem("usage", JSON.stringify(usage));
    showSuggestions();
}

// 轉成 Strava description 的格式
function toText() {
    const lines = [];
    let previous = null;
    for (const e of entries) {
        let set = e.sets > 1 ? `${e.reps}*${e.sets}` : `${e.reps}`;
        if (e.weight) set = `${e.weight} ${set}`;

        // 同一項目連續做就接在同一行 (自重不接，避免和重量混淆)
        if (previous && previous.name === e.name && previous.weight && e.weight) {
            lines[lines.length - 1] += ` ${set}`;
        } else {
            lines.push(`${e.name} ${set}`);
        }
        previous = e;
    }
    return lines.join("\n");
}

// entries 有變動時呼叫：存起來並更新畫面
function update() {
    localStorage.setItem("entries", JSON.stringify(entries));
    $("output").value = toText();
}

$("form").onsubmit = event => {
    event.preventDefault();  // 不要讓表單重新整理頁面
    const name = normalize($("exercise").value);
    entries.push({
        name,
        weight: $("weight").value,
        reps: Number($("reps").value),
        sets: Number($("sets").value),
    });
    countUsage(name, 1);
    $("exercise").value = name;  // 顯示統一後的寫法，方便接著做下一組
    update();
};

$("exercise").onchange = () => {
    $("weight").value = "";
    $("reps").value = "";
    $("sets").value = "";
}
$("copy").onclick = () => navigator.clipboard.writeText($("output").value);
$("undo").onclick = () => {
    const removed = entries.pop();
    if (removed) countUsage(removed.name, -1);
    update();
};
$("clear").onclick = () => {
    if (confirm("清空本次訓練？")) { entries = []; update(); }
};

showSuggestions();
update();
