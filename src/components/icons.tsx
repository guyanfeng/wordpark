import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function IconBase({ children, ...props }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      focusable="false"
      viewBox="0 0 24 24"
      {...props}
    >
      {children}
    </svg>
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      focusable="false"
      viewBox="0 0 32 32"
    >
      <path d="M5 25V10h22v15" stroke="currentColor" strokeWidth="1.7" />
      <path d="M2 25h28M9 10V5h14v5" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M16 19c0-4 3-6 7-6-1 4-3 6-7 6Z"
        fill="currentColor"
      />
      <path d="M16 19v3" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function ArrowRight(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function BackArrow(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19 12H5M11 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function SoundOn(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M4 10v4h4l5 4V6l-5 4H4Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <path d="M16 9c1.4 1.7 1.4 4.3 0 6M19 6c2.8 3.3 2.8 8.7 0 12" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function SoundOff(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M4 10v4h4l5 4V6l-5 4H4Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <path d="m17 10 4 4m0-4-4 4" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function ReplayIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19 8v5h-5" stroke="currentColor" strokeWidth="2" />
      <path d="M18 13a7 7 0 1 1-2-5" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function HintIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M12 5c4 2 6 5 6 8-3 0-5-1-6-3-1 2-3 3-6 3 0-3 2-6 6-8Z"
        fill="currentColor"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.2"
      />
    </IconBase>
  );
}

export function BackspaceIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 6h11v12H9l-5-6 5-6Z" stroke="currentColor" strokeWidth="2" />
      <path d="m12 9 5 6m0-6-5 6" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function SubmitIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 12h13M12 6l6 6-6 6M20 5v14" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2.4" />
    </IconBase>
  );
}

export function CrossIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" />
    </IconBase>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" />
    </IconBase>
  );
}

export function LeafStamp({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      focusable="false"
      viewBox="0 0 24 24"
    >
      <path d="M12 19c0-5 3-8 8-8-1 5-4 8-8 8Z" fill="currentColor" />
      <path d="M12 19v2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function SeedIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M15 4c3 3 3 7 0 10s-7 3-10 0c3-3 7-3 10 0 0-4 0-7 0-10Z"
        fill="currentColor"
      />
    </IconBase>
  );
}

export function SproutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20v-8" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 14c-5 0-7-3-7-7 4 0 7 2 7 5 0-3 3-5 7-5 0 4-2 7-7 7Z"
        fill="currentColor"
      />
    </IconBase>
  );
}

export function DroopIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20v-9c0-3 2-5 5-5" stroke="currentColor" strokeWidth="2" />
      <path
        d="M17 6c2 3 1 6-2 8 0-3-1-5-4-6 2-2 4-3 6-2Z"
        fill="currentColor"
      />
    </IconBase>
  );
}

export function GateIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7 3v18M4 21h6" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      <path d="M7 4h11l-3 4.5 3 4.5H7z" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" />
    </IconBase>
  );
}
