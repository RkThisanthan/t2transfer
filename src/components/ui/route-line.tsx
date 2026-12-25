type Props = { pickup: string; drop: string; className?: string; /** One line per place, for list rows. */ truncate?: boolean };

/** A transfer drawn as a route: pickup (blue ring) joined to drop (green dot). Used wherever a journey is shown. */
export function RouteLine({ pickup, drop, className = "", truncate = false }: Props) {
  const text = truncate ? "truncate" : "break-words";
  return (
    <ol className={`flex min-w-0 flex-col text-[13px] leading-5 text-ink ${className}`}>
      <li className="relative flex min-w-0 gap-3 pb-2">
        <span aria-hidden="true" className="absolute top-[15px] -bottom-[5px] left-1 w-0.5 bg-brand/30" />
        <span aria-hidden="true" className="mt-[5px] size-2.5 shrink-0 rounded-full border-2 border-brand bg-white" />
        <span className={`min-w-0 ${text}`} title={truncate ? pickup : undefined}><span className="sr-only">Pickup: </span>{pickup}</span>
      </li>
      <li className="flex min-w-0 gap-3">
        <span aria-hidden="true" className="mt-[5px] size-2.5 shrink-0 rounded-full bg-accent-green" />
        <span className={`min-w-0 ${text}`} title={truncate ? drop : undefined}><span className="sr-only">Drop: </span>{drop}</span>
      </li>
    </ol>
  );
}
