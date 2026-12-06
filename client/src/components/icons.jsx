// Icon set copied from the design source (12x12 viewBox, currentColor).
const base = (size, children, extra = {}) => (
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" focusable="false" {...extra}>{children}</svg>
);

export const Check = ({ size = 11 }) => base(size, <path d="M2 6.5 5 9.5 10 3" fill="none" stroke="currentColor" strokeWidth="2" />);
export const Square = ({ size = 10 }) => base(size, <rect x="2" y="2" width="8" height="8" fill="currentColor" />);
export const Dot = ({ size = 11 }) => base(size, <circle cx="6" cy="6" r="4" fill="currentColor" />);
export const Clock = ({ size = 12 }) => base(size, <><circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M6 3.5V6l2 1" fill="none" stroke="currentColor" strokeWidth="1.4" /></>);
export const Chevron = ({ size = 12, className = "chev" }) => base(size, <path d="M4 2 8 6 4 10" fill="none" stroke="currentColor" strokeWidth="2" />, { className });
export const Warn = ({ size = 14 }) => base(size, <><path d="M6 1.5 11 10.5H1Z" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M6 5v2.5M6 9v.01" stroke="currentColor" strokeWidth="1.6" /></>);
export const Up = ({ size = 10 }) => base(size, <path d="M6 2 11 10H1Z" fill="currentColor" />);
export const Down = ({ size = 10 }) => base(size, <path d="M6 10 1 2h10Z" fill="currentColor" />);
export const Diamond = ({ size = 10 }) => base(size, <path d="M6 1 11 6 6 11 1 6Z" fill="currentColor" />);
export const Dashed = ({ size = 12 }) => base(size, <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2 2" />);
export const Lines = ({ size = 10 }) => base(size, <path d="M1 3h10M1 6h10M1 9h7" stroke="currentColor" strokeWidth="1.6" />);

export function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" role="img" aria-label="QuantLens logo">
      <circle cx="13" cy="13" r="8.5" fill="none" stroke="#1E6B4B" strokeWidth="3" />
      <path d="M19.5 19.5 26 26" stroke="#1E6B4B" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M8.5 15.5 11.5 12.5 14 14.5 17.5 10" fill="none" stroke="#1E6B4B" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
