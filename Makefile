.PHONY: setup dev test
setup:
	node scripts/setup.js
dev:
	node scripts/dev-all.js
test:
	node scripts/test-all.js
