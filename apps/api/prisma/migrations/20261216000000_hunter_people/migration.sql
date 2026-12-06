-- Hunter.io as an optional people source, with each user's own key.
ALTER TYPE "ApiKeyKind" ADD VALUE 'HUNTER';
ALTER TYPE "ContactSource" ADD VALUE 'HUNTER';
ALTER TYPE "EmailState" ADD VALUE 'PROVIDER_VALID';
ALTER TYPE "EmailState" ADD VALUE 'PROVIDER_RISKY';
