// The word ADMIN beside the logo, drawn in the lettering of the logo itself: the same height as its small
// letters, the same heavy and light strokes and the same softly rounded ends. Units are those of the logo
// at 1400 wide, so the two always keep the same proportions (see .admin-word in globals.css).
export function AdminWord() {
  return (
    <span aria-hidden className="admin-word">
      <svg viewBox="0 0 724 284" fill="#14452f" stroke="#14452f" strokeWidth={14} strokeLinejoin="round">
        <g transform="translate(0 93)">
          <path d="M7 131H17L74 14L66 7H60ZM60 7H77L135 131H110ZM34 93H98V102H34Z" />
          <path transform="translate(8)" fillRule="evenodd" d="M163 7H206C266 7 298 32 298 69C298 106 266 131 206 131H163ZM191 15V123H203C241 123 260 104 260 69C260 34 241 15 203 15Z" />
          <path transform="translate(18)" d="M325 131V7H337L398 88L459 7H475V131H453V41L401 108H394L338 35V131Z" />
          <path transform="translate(28)" d="M505 7H527V131H505Z" />
          <path transform="translate(40)" d="M555 131V7H571L662 101V7H673V131H660L568 36V131Z" />
        </g>
      </svg>
    </span>
  );
}
