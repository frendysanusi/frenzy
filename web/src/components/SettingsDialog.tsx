import { type Lang, NAME_MAX } from "@frenzy/shared";
import { useEffect, useState } from "react";
import { LANGS, type Text, type Theme } from "../lib/i18n";
import { Modal } from "./Modal";
import { Segment } from "./Segment";

interface Props {
  open: boolean;
  t: Text;
  name: string;
  theme: Theme;
  lang: Lang;
  onName: (name: string) => void;
  onTheme: (theme: Theme) => void;
  onLang: (lang: Lang) => void;
  onClose: () => void;
}

export function SettingsDialog({ open, t, name, theme, lang, onName, onTheme, onLang, onClose }: Props) {
  const [draft, setDraft] = useState(name);
  useEffect(() => {
    if (open) setDraft(name);
  }, [open, name]);

  return (
    <Modal open={open} onClose={onClose} dismissable={!!name} className="settings" labelledBy="settings-title">
      <form
        className="sheet-body"
        onSubmit={(e) => {
          e.preventDefault();
          onName(draft.trim());
          onClose();
        }}
      >
        <h2 id="settings-title">{name ? t.settings : t.welcome}</h2>
        {!name && <p className="meta">{t.welcomeSteps}</p>}
        <div className="control">
          <label className="control-label" htmlFor="name-input">
            {t.nameLabel}
          </label>
          <input
            id="name-input"
            name="nickname"
            autoComplete="nickname"
            maxLength={NAME_MAX}
            required
            placeholder={t.namePh}
            value={draft}
            onChange={(e) => {
              e.target.setCustomValidity(e.target.value.trim() ? "" : t.nameRequired);
              setDraft(e.target.value);
            }}
          />
          <span className="meta">{t.nameHelp}</span>
        </div>
        <div className="control">
          <span className="control-label" id="theme-label">
            {t.theme}
          </span>
          <Segment
            labelledBy="theme-label"
            options={Object.entries(t.themes) as [Theme, string][]}
            value={theme}
            onChange={onTheme}
          />
        </div>
        <div className="control">
          <span className="control-label" id="lang-label">
            {t.language}
          </span>
          <Segment
            labelledBy="lang-label"
            options={Object.entries(LANGS) as [Lang, string][]}
            value={lang}
            onChange={onLang}
          />
        </div>
        <button className="btn primary" type="submit">
          {name ? t.save : t.begin}
        </button>
        {name && (
          <button type="button" className="sheet-close" aria-label={t.close} onClick={onClose}>
            ✕
          </button>
        )}
      </form>
    </Modal>
  );
}
