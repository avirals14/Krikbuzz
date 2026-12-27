import React, { useRef, useState } from 'react';
import { AudioLines, Check, ChevronDown } from 'lucide-react';

const styles = ['Professional', 'Analytical', 'Enthusiastic'];

export function CommentaryStyle({ value, onChange }) {
  const [open, toggle] = useState(false);
  const trigger = useRef(null);
  const current = styles.find((x) => x.toLowerCase() === value) || styles[0];
  function close() {
    toggle(false);
    trigger.current.focus({ preventScroll: true });
  }
  return (
    <div className="commentary-mode">
      Commentary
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
                ? styles.indexOf(current)
                : (i + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
            ].focus();
          }
        }}
      >
        <button
          ref={trigger}
          aria-expanded={open}
          aria-label={'Commentary style: ' + current}
          onClick={() => toggle(!open)}
        >
          <AudioLines size={16} />
          {current}
          <ChevronDown size={14} />
        </button>
        {open && (
          <div className="style-options" role="group" aria-label="Commentary styles">
            {styles.map((label) => (
              <button
                key={label}
                aria-pressed={label === current}
                onClick={() => {
                  const next = label.toLowerCase();
                  onChange(next);
                  localStorage.commentaryMode = next;
                  close();
                }}
              >
                {label}
                {label === current && <Check size={16} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
