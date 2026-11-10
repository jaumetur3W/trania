import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import Request

from app.core.config import get_settings


class LoginRateLimiter:
    def __init__(self) -> None:
        self._attempts: dict[str, deque[float]] = defaultdict(deque)
        self._locks: dict[str, float] = {}
        self._guard = Lock()
        self._last_signature: tuple[int, int, int, int] | None = None

    @staticmethod
    def _ip(request: Request) -> str:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",", 1)[0].strip() or "unknown"
        if request.client is not None:
            return request.client.host
        return "unknown"

    @staticmethod
    def _retry_after(remaining: float) -> str:
        return str(max(1, int(remaining)))

    def _settings(self):
        settings = get_settings()
        return (
            settings.login_max_attempts,
            settings.login_window_seconds,
            settings.login_lockout_seconds,
            settings.login_ip_max_attempts,
        )

    def _sync_state(self) -> None:
        signature = self._settings()
        if self._last_signature != signature:
            self._attempts.clear()
            self._locks.clear()
            self._last_signature = signature

    def _prune(self, key: str, now: float, window_seconds: int) -> None:
        attempts = self._attempts.get(key)
        if not attempts:
            return
        while attempts and now - attempts[0] > window_seconds:
            attempts.popleft()
        if not attempts:
            self._attempts.pop(key, None)

    def check_blocked(self, request: Request, username: str) -> str | None:
        self._sync_state()
        now = time.monotonic()
        max_attempts, window_seconds, lockout_seconds, ip_max_attempts = self._settings()
        account_key = f"acct:{username.lower()}"
        ip_key = f"ip:{self._ip(request)}"
        with self._guard:
            for key in (account_key, ip_key):
                lock_until = self._locks.get(key)
                if lock_until and lock_until > now:
                    return self._retry_after(lock_until - now)
                if lock_until and lock_until <= now:
                    self._locks.pop(key, None)
            self._prune(account_key, now, window_seconds)
            self._prune(ip_key, now, window_seconds)
        return None

    def record_failure(self, request: Request, username: str) -> str | None:
        self._sync_state()
        now = time.monotonic()
        max_attempts, window_seconds, lockout_seconds, ip_max_attempts = self._settings()
        account_key = f"acct:{username.lower()}"
        ip_key = f"ip:{self._ip(request)}"
        with self._guard:
            self._prune(account_key, now, window_seconds)
            self._prune(ip_key, now, window_seconds)
            self._attempts[account_key].append(now)
            self._attempts[ip_key].append(now)
            if len(self._attempts[account_key]) > max_attempts:
                lock_until = now + lockout_seconds
                self._locks[account_key] = lock_until
                self._locks[ip_key] = lock_until
                return self._retry_after(lock_until - now)
            if len(self._attempts[ip_key]) > ip_max_attempts:
                lock_until = now + lockout_seconds
                self._locks[account_key] = lock_until
                self._locks[ip_key] = lock_until
                return self._retry_after(lock_until - now)
        return None

    def reset(self, request: Request, username: str) -> None:
        self._sync_state()
        account_key = f"acct:{username.lower()}"
        ip_key = f"ip:{self._ip(request)}"
        with self._guard:
            self._attempts.pop(account_key, None)
            self._attempts.pop(ip_key, None)
            self._locks.pop(account_key, None)
            self._locks.pop(ip_key, None)

    def clear(self) -> None:
        with self._guard:
            self._attempts.clear()
            self._locks.clear()
            self._last_signature = None


login_limiter = LoginRateLimiter()
