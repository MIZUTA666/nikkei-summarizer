// 設定画面：APIキー・モデル・プリセット（要約形式）の編集

import { buildSystemPrompt, clampLength } from "./prompt";
import {
  defaultPresets,
  LENGTH_LABELS,
  loadSettings,
  MODELS,
  saveSettings,
  uid,
  type Preset,
  type Settings,
} from "./settings";

const $ = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;

let settings: Settings;
let editingId = "";

// ---------- 保存（入力のたびに自動保存） ----------

let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    await saveSettings(settings);
    const el = $("saved");
    el.textContent = "保存しました";
    setTimeout(() => (el.textContent = ""), 1500);
  }, 300);
  renderPreview();
}

const editing = (): Preset => settings.presets.find((p) => p.id === editingId) ?? settings.presets[0];

// ---------- API設定 ----------

function bindGeneral() {
  const apiKey = $("apiKey");
  const model = $<HTMLSelectElement>("model");
  const effort = $<HTMLSelectElement>("effort");
  const history = $("historyEnabled");

  // 以前に手入力した、一覧にないモデル名も選択肢として残す
  const choices = MODELS.some((m) => m.id === settings.model)
    ? MODELS
    : [...MODELS, { id: settings.model, label: settings.model }];
  model.innerHTML = choices.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`).join("");

  apiKey.value = settings.apiKey;
  model.value = settings.model;
  effort.value = settings.effort;
  history.checked = settings.historyEnabled;

  apiKey.addEventListener("input", () => {
    settings.apiKey = apiKey.value.trim();
    scheduleSave();
  });
  model.addEventListener("change", () => {
    settings.model = model.value;
    scheduleSave();
  });
  effort.addEventListener("change", () => {
    settings.effort = effort.value as Settings["effort"];
    scheduleSave();
  });
  history.addEventListener("change", () => {
    settings.historyEnabled = history.checked;
    scheduleSave();
  });
  $("toggle-key").addEventListener("click", (e) => {
    const show = apiKey.type === "password";
    apiKey.type = show ? "text" : "password";
    (e.currentTarget as HTMLButtonElement).textContent = show ? "隠す" : "表示";
  });
}

// ---------- プリセット ----------

function renderPresetSelect() {
  const sel = $<HTMLSelectElement>("preset-select");
  sel.innerHTML = settings.presets
    .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`)
    .join("");
  sel.value = editing().id;
}

function renderEditor() {
  const p = editing();
  editingId = p.id;
  $("p-name").value = p.name;
  $("p-length").value = String(p.length);
  $<HTMLSelectElement>("p-style").value = p.style;
  $("p-reader").value = p.reader;
  $("p-tone").value = p.tone;
  $<HTMLSelectElement>("p-knowledge").value = p.knowledge;
  $("p-glossary").checked = p.glossary;
  $<HTMLTextAreaElement>("p-extra").value = p.extra;
  renderLength();
  renderSections();
  renderPreview();
}

function renderLength() {
  const n = clampLength(Number($("p-length").value));
  $("p-length-label").textContent = LENGTH_LABELS[n].label;
  $("p-length-guide").textContent = LENGTH_LABELS[n].guide;
}

function renderSections() {
  const p = editing();
  const ul = $("sections");
  ul.innerHTML = "";
  p.sections.forEach((s, i) => {
    const li = document.createElement("li");
    li.className = "section-item";
    li.innerHTML = `
      <div class="row">
        <input type="checkbox" class="s-enabled" title="このセクションを出力する">
        <input class="s-title" placeholder="見出し（例：背景）">
        <button type="button" class="small s-up" title="上へ">↑</button>
        <button type="button" class="small s-down" title="下へ">↓</button>
        <button type="button" class="small danger s-del" title="削除">✕</button>
      </div>
      <textarea class="s-instr" rows="2" placeholder="このセクションに何を書くか"></textarea>`;
    const enabled = li.querySelector<HTMLInputElement>(".s-enabled")!;
    const title = li.querySelector<HTMLInputElement>(".s-title")!;
    const instr = li.querySelector<HTMLTextAreaElement>(".s-instr")!;
    enabled.checked = s.enabled;
    title.value = s.title;
    instr.value = s.instruction;
    li.classList.toggle("disabled", !s.enabled);

    enabled.addEventListener("change", () => {
      s.enabled = enabled.checked;
      li.classList.toggle("disabled", !s.enabled);
      scheduleSave();
    });
    title.addEventListener("input", () => {
      s.title = title.value;
      scheduleSave();
    });
    instr.addEventListener("input", () => {
      s.instruction = instr.value;
      scheduleSave();
    });
    li.querySelector(".s-up")!.addEventListener("click", () => moveSection(i, -1));
    li.querySelector(".s-down")!.addEventListener("click", () => moveSection(i, 1));
    li.querySelector(".s-del")!.addEventListener("click", () => {
      p.sections.splice(i, 1);
      renderSections();
      scheduleSave();
    });
    ul.append(li);
  });
}

function moveSection(i: number, dir: number) {
  const list = editing().sections;
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  renderSections();
  scheduleSave();
}

function renderPreview() {
  const p = editing();
  if (p) $("prompt-preview").textContent = buildSystemPrompt(p);
}

function bindPresetEditor() {
  $<HTMLSelectElement>("preset-select").addEventListener("change", (e) => {
    editingId = (e.target as HTMLSelectElement).value;
    renderEditor();
  });

  const bindText = (id: string, key: "name" | "reader" | "tone" | "extra") => {
    $(id).addEventListener("input", (e) => {
      editing()[key] = (e.target as HTMLInputElement).value;
      if (key === "name") renderPresetSelect();
      scheduleSave();
    });
  };
  bindText("p-name", "name");
  bindText("p-reader", "reader");
  bindText("p-tone", "tone");
  bindText("p-extra", "extra");

  $("p-length").addEventListener("input", () => {
    editing().length = clampLength(Number($("p-length").value));
    renderLength();
    scheduleSave();
  });
  $("p-style").addEventListener("change", (e) => {
    editing().style = (e.target as HTMLSelectElement).value as Preset["style"];
    scheduleSave();
  });
  $("p-knowledge").addEventListener("change", (e) => {
    editing().knowledge = (e.target as HTMLSelectElement).value as Preset["knowledge"];
    scheduleSave();
  });
  $("p-glossary").addEventListener("change", (e) => {
    editing().glossary = (e.target as HTMLInputElement).checked;
    scheduleSave();
  });

  $("add-section").addEventListener("click", () => {
    editing().sections.push({ id: uid(), title: "", instruction: "", enabled: true });
    renderSections();
    scheduleSave();
    const titles = document.querySelectorAll<HTMLInputElement>(".s-title");
    titles[titles.length - 1]?.focus();
  });

  $("add-preset").addEventListener("click", () => {
    const copy: Preset = structuredClone(editing());
    copy.id = uid();
    copy.name = `${copy.name}（コピー）`;
    copy.sections = copy.sections.map((s) => ({ ...s, id: uid() }));
    settings.presets.push(copy);
    editingId = copy.id;
    renderPresetSelect();
    renderEditor();
    scheduleSave();
    $("p-name").select();
  });

  $("delete-preset").addEventListener("click", () => {
    if (settings.presets.length <= 1) {
      alert("最後のプリセットは削除できません。");
      return;
    }
    if (!confirm(`「${editing().name}」を削除しますか？`)) return;
    settings.presets = settings.presets.filter((p) => p.id !== editingId);
    if (!settings.presets.some((p) => p.id === settings.activePresetId)) {
      settings.activePresetId = settings.presets[0].id;
    }
    editingId = settings.presets[0].id;
    renderPresetSelect();
    renderEditor();
    scheduleSave();
  });
}

// ---------- バックアップ ----------

function bindBackup() {
  $("export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ presets: settings.presets }, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "nikkei-summarizer-presets.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("import").addEventListener("change", async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const presets: Preset[] = data.presets;
      if (!Array.isArray(presets) || !presets.every(isPreset)) throw new Error("形式が正しくありません");
      // 古い書き出しファイルで欠けている項目は既定値で補う
      const base = defaultPresets()[0];
      settings.presets = presets.map((p) => ({
        ...base,
        ...p,
        sections: p.sections.map((s) => ({ ...s, id: s.id ?? uid(), enabled: s.enabled ?? true })),
      }));
      settings.activePresetId = presets[0].id;
      editingId = presets[0].id;
      renderPresetSelect();
      renderEditor();
      scheduleSave();
    } catch (err) {
      alert(`読み込みに失敗しました: ${(err as Error).message}`);
    }
  });

  $("reset").addEventListener("click", () => {
    if (!confirm("プリセットをすべて初期状態に戻しますか？（独自に作ったものは消えます）")) return;
    settings.presets = defaultPresets();
    settings.activePresetId = settings.presets[0].id;
    editingId = settings.presets[0].id;
    renderPresetSelect();
    renderEditor();
    scheduleSave();
  });
}

function isPreset(p: unknown): p is Preset {
  const x = p as Preset;
  return (
    typeof x?.id === "string" &&
    typeof x.name === "string" &&
    Array.isArray(x.sections) &&
    x.sections.every((s) => typeof s?.title === "string" && typeof s.instruction === "string") &&
    typeof x.length === "number"
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// ---------- 起動 ----------

(async () => {
  settings = await loadSettings();
  editingId = settings.activePresetId;
  bindGeneral();
  bindPresetEditor();
  bindBackup();
  renderPresetSelect();
  renderEditor();
})();
