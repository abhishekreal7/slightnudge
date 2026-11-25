import Image from 'next/image';
import Link from 'next/link';

export function ProductWindow() {
  return (
    <Link
      href="/editor"
      aria-label="Try the SlightNudge editor in the playground"
      className="block overflow-hidden rounded-xl border border-[#dce3dd] shadow-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700"
    >
      <Image
        src="/images/slightnudge-current-editor.webp"
        alt="The SlightNudge editor with the Apex Studio sample page and its heading selected"
        width={1360}
        height={850}
        sizes="(max-width: 1220px) 95vw, 1180px"
        className="block h-auto w-full"
        unoptimized
      />
    </Link>
  );
}
