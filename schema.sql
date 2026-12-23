-- kimjaedong.com · D1 스키마
-- Cloudflare 대시보드 > Storage & Databases > D1 > 콘솔에 이 내용을 붙여넣고 실행합니다.

-- 1. 신청 (파트너 등록 · 문의)
CREATE TABLE IF NOT EXISTS leads (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at      TEXT    NOT NULL,
  kind            TEXT    NOT NULL DEFAULT 'join',   -- join(파트너 등록) | inquiry(문의)
  name            TEXT    NOT NULL,
  phone           TEXT    NOT NULL,
  email           TEXT,
  region          TEXT,
  interest        TEXT,                              -- 관심 분야
  expertise       TEXT,                              -- 보유 전문 분야
  message         TEXT,
  channel         TEXT,                              -- 유입 경로
  landing         TEXT,                              -- 처음 들어온 페이지
  status          TEXT    NOT NULL DEFAULT 'new',    -- new | contacted | hold | done | drop
  memo            TEXT,
  agree_marketing INTEGER NOT NULL DEFAULT 0,
  ip_hash         TEXT,
  ua              TEXT,
  updated_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_leads_created  ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_leads_status   ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_kind     ON leads(kind);

-- 2. 방문 기록 (개인정보 없이 일일 해시로만 고유 방문자 집계)
CREATE TABLE IF NOT EXISTS visits (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  day       TEXT NOT NULL,
  ts        TEXT NOT NULL,
  path      TEXT NOT NULL,
  ref_host  TEXT,
  channel   TEXT,          -- naver | google | daum | sns | referral | direct
  device    TEXT,          -- mobile | tablet | desktop
  visitor   TEXT           -- 일일 해시 (IP·UA 원본은 저장하지 않음)
);
CREATE INDEX IF NOT EXISTS idx_visits_day     ON visits(day);
CREATE INDEX IF NOT EXISTS idx_visits_path    ON visits(path);
CREATE INDEX IF NOT EXISTS idx_visits_visitor ON visits(visitor);

-- 3. 관리자 세션
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ua         TEXT
);

-- 4. 설정 (KPI 목표 등)
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
INSERT OR IGNORE INTO settings (key, value) VALUES ('goal_monthly_leads', '20');
INSERT OR IGNORE INTO settings (key, value) VALUES ('goal_monthly_visitors', '2000');
