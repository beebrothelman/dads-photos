#!/bin/sh
# Prints the results, and succeeds only if every check passed, the self-update ones included.
cat out/shots/result.txt out/update.txt 2>/dev/null | grep -E "^(PASS|FAIL|PAGE|JS|STOPPED|ALL|FAILED|still|sent=|ended|before |going |Android asks|no box|status|[0-9-]+ .*update)" | cut -c1-300
grep -q "^ALL PASSED" out/shots/result.txt && ! grep -q "^FAIL" out/update.txt && [ "$(grep -c "^PASS" out/update.txt)" -ge 15 ]
