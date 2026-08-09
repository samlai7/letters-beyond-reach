# Versioned backup fixtures

Every file here must contain synthetic data only. Never replace a fixture with a real backup.

`v1-synthetic.jiyuan` is a deterministic version-1 compatibility fixture. Its test-only password is:

```text
synthetic-fixture-password-v1
```

The plaintext contains one fictional recipient and one visibly synthetic sealed letter dated 2026-08-09. The fixed salt and IV exist only to make this public compatibility artifact reproducible; they must never be copied into production export code.
