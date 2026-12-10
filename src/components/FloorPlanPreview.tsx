import type { SpaceLayoutOption } from '../types/eventhall';

interface FloorPlanPreviewProps {
  spaceName: string;
  dimensions: string;
  layout: SpaceLayoutOption;
  isCombinedHall: boolean;
}

export function FloorPlanPreview({
  spaceName,
  dimensions,
  layout,
  isCombinedHall,
}: FloorPlanPreviewProps) {
  return (
    <div className="border border-white/10 bg-[#0E121A] rounded-lg p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div>
          <p className="text-xs font-medium text-[#D4B475]">Architectural Plan · {layout.name}</p>
          <p className="text-sm font-medium text-[#F4EFE6] mt-0.5">{spaceName}</p>
        </div>
        <p className="text-xs font-mono tabular-nums text-[#A6A095]">{dimensions}</p>
      </div>

      <svg
        viewBox="0 0 420 220"
        className="w-full h-48 border border-white/10 bg-[#121620] rounded"
        role="img"
        aria-label={`Architectural seating diagram for ${spaceName} in ${layout.name} layout`}
      >
        {/* Outer stone perimeter */}
        <rect x="16" y="16" width="388" height="188" fill="#0B0D12" stroke="#D4B475" strokeOpacity="0.45" strokeWidth="1.5" />
        {isCombinedHall && (
          <line
            x1="210"
            y1="16"
            x2="210"
            y2="204"
            stroke="#D4B475"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
        )}
        {/* Focal Stage / Ceremony Apse */}
        <rect x="155" y="24" width="110" height="22" rx="2" fill="#D4B475" />
        <text x="210" y="39" textAnchor="middle" fill="#0B0D12" fontSize="9" fontWeight="600" fontFamily="Manrope, sans-serif">
          Focal Stage / Apse
        </text>

        {/* Layout Geometry */}
        {layout.id === 'banquet' && (
          <g fill="#191F2C" stroke="#D4B475" strokeWidth="1">
            {[78, 144, 276, 342].map((cx) =>
              [82, 128, 174].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="15" />),
            )}
            <rect x="176" y="88" width="68" height="72" rx="2" fill="#121620" stroke="#F4EFE6" strokeOpacity="0.35" strokeDasharray="3 2" />
            <text x="210" y="127" textAnchor="middle" fill="#A6A095" fontSize="8" stroke="none">
              Dance Floor
            </text>
          </g>
        )}

        {layout.id === 'estate' && (
          <g fill="#191F2C" stroke="#D4B475" strokeWidth="1">
            {[86, 152, 268, 334].map((x) => (
              <g key={x}>
                <rect x={x - 14} y="68" width="28" height="114" rx="2" />
                {[78, 98, 118, 138, 158, 174].map((y) => (
                  <g key={y} fill="#F4EFE6" stroke="none" opacity="0.75">
                    <circle cx={x - 19} cy={y} r="2.2" />
                    <circle cx={x + 19} cy={y} r="2.2" />
                  </g>
                ))}
              </g>
            ))}
          </g>
        )}

        {layout.id === 'theater' && (
          <g>
            {[68, 86, 104, 122, 140, 158, 176].map((y) => (
              <g key={y}>
                <rect x="52" y={y} width="136" height="8" rx="1.5" fill="#191F2C" stroke="#D4B475" strokeWidth="0.8" />
                <rect x="232" y={y} width="136" height="8" rx="1.5" fill="#191F2C" stroke="#D4B475" strokeWidth="0.8" />
              </g>
            ))}
            <text x="210" y="128" textAnchor="middle" fill="#A6A095" fontSize="8">
              Center Aisle
            </text>
          </g>
        )}

        {layout.id === 'cocktail' && (
          <g>
            <rect x="34" y="64" width="22" height="92" rx="2" fill="#D4B475" />
            <text x="45" y="114" textAnchor="middle" fill="#0B0D12" fontSize="7" fontWeight="600" transform="rotate(-90 45 114)">
              Bar
            </text>
            <rect x="364" y="64" width="22" height="92" rx="2" fill="#D4B475" />
            <text x="375" y="114" textAnchor="middle" fill="#0B0D12" fontSize="7" fontWeight="600" transform="rotate(90 375 114)">
              Bar
            </text>
            {[115, 178, 242, 305].map((cx) =>
              [84, 134, 176].map((cy) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="7" fill="#191F2C" stroke="#D4B475" strokeWidth="1" />
              )),
            )}
          </g>
        )}

        <rect x="174" y="196" width="72" height="10" fill="#121620" stroke="#D4B475" strokeOpacity="0.6" strokeWidth="1" />
        <text x="210" y="204" textAnchor="middle" fill="#F4EFE6" fontSize="7">
          Step-Free Entry
        </text>
      </svg>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A6A095]">
        <span>{layout.description}</span>
        <span className="font-mono tabular-nums text-[#F4EFE6]">
          Max {layout.capacity} guests · {layout.setupMinutes}m setup
        </span>
      </div>
    </div>
  );
}
