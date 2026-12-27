import React, { useRef, useState } from 'react';
import { AudioLines, Check, ChevronDown } from 'lucide-react';

const styles = ['Professional', 'Analytical', 'Enthusiastic'];

export function CommentaryStyle({ value, onChange }) {
  return (
    <div className="commentary-mode">
      Commentary
      <Picker
        label="Commentary style"
        icon={<AudioLines size={16} />}
        value={value}
        options={styles.map((name) => ({ id: name.toLowerCase(), name }))}
        onChange={(next) => {
          onChange(next);
          localStorage.commentaryMode = next;
        }}
      />
    </div>
  );
}

export function Picker({ label, icon, value, options, onChange }) {
  const [open, toggle] = useState(false);
  const trigger = useRef(null);
  const current = options.find((x) => x.id === value) || options[0];
  function close() {
    toggle(false);
    trigger.current.focus({ preventScroll: true });
  }
  return (
    <div
      className="style-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
        if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          if (!open) return toggle(true);
          const items = [...e.currentTarget.querySelectorAll('.style-options button')];
          const i = items.indexOf(e.target);
          items[
            i < 0
              ? options.indexOf(current)
              : (i + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
          ].focus();
        }
      }}
    >
      <button
        ref={trigger}
        aria-expanded={open}
        aria-label={label + ': ' + current.name}
        onClick={() => toggle(!open)}
      >
        {icon}
        {current.name}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="style-options" role="group" aria-label={label}>
          {options.map(({ id, name }) => (
            <button
              key={id}
              aria-pressed={id === current.id}
              onClick={() => {
                onChange(id);
                close();
              }}
            >
              {name}
              {id === current.id && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
