import { ImageResponse } from 'next/og';

export const alt = 'Ghostboard — Stealth AI Teleprompter & Live Interview Copilot';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#050507',
          backgroundImage:
            'radial-gradient(circle at 18% 18%, rgba(56, 189, 248, 0.20) 0%, transparent 52%), radial-gradient(circle at 84% 78%, rgba(141, 84, 255, 0.22) 0%, transparent 54%), radial-gradient(circle at 52% 95%, rgba(0, 210, 148, 0.14) 0%, transparent 48%)',
          color: '#FAFAFA',
          padding: '56px 64px',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        }}
      >
        {/* Top Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #38bdf8 0%, #8d54ff 55%, #00d294 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '22px',
                fontWeight: 900,
                color: '#050507',
              }}
            >
              G
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '0.06em' }}>
                GHOSTBOARD
              </span>
              <span style={{ fontSize: '13px', color: '#9ca3af', letterSpacing: '0.16em' }}>
                STEALTH INTERVIEW TELEPROMPTER
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 18px',
              borderRadius: '9999px',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              fontSize: '15px',
              color: '#bae6fd',
              fontWeight: 600,
            }}
          >
            <div
              style={{
                width: '9px',
                height: '9px',
                borderRadius: '9999px',
                backgroundColor: '#00d294',
              }}
            />
            <span>Live Copilot · v1.2.0</span>
          </div>
        </div>

        {/* Center Headline */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            maxWidth: '960px',
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: '60px',
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
              color: '#FAFAFA',
            }}
          >
            Stealth AI Teleprompter for Technical Interviews
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: '25px',
              lineHeight: 1.4,
              color: '#a1a1aa',
            }}
          >
            16kHz Deepgram Nova-3 speech capture, hardware screen-share exclusion, and structured
            Senior recall bullets in ~300ms–1.2s right in your webcam eyeline.
          </div>
        </div>

        {/* Bottom Metric Pills */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            borderTop: '1px solid rgba(255, 255, 255, 0.10)',
            paddingTop: '28px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 18px',
              borderRadius: '14px',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(0, 210, 148, 0.35)',
              fontSize: '17px',
              fontWeight: 600,
              color: '#a7f3d0',
            }}
          >
            WDA_EXCLUDEFROMCAPTURE
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 18px',
              borderRadius: '14px',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              fontSize: '17px',
              fontWeight: 600,
              color: '#bae6fd',
            }}
          >
            ~300ms–1.2s Edge TTFT
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 18px',
              borderRadius: '14px',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(141, 84, 255, 0.38)',
              fontSize: '17px',
              fontWeight: 600,
              color: '#ddd6fe',
            }}
          >
            16kHz PCM Loopback
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
