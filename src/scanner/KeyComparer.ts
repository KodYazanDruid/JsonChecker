import { MethodMatch } from '../roslyn/RoslynClient';
import { ScannedJsonFile } from './JsonScanner';

export interface MissingKey {
    ruleName: string;
    file: ScannedJsonFile;
    key: string;
    matches: MethodMatch[];
    targetPath: string[];
    insertValue: unknown;
}

export class KeyComparer {

	public static compare(
		matches: MethodMatch[],
		jsonFiles: ScannedJsonFile[],
		targetPath: string,
		insertValue: unknown
	): MissingKey[] {

        const missing: MissingKey[] = [];

        for (const file of jsonFiles) {
            const existingKeys = new Set(file.keys);

            const missingByKey = new Map<string, MethodMatch[]>();

            for (const match of matches) {
                if (existingKeys.has(match.value)){
					continue;
				}

                const occurrences = missingByKey.get(match.value) ?? [];
                occurrences.push(match);

                missingByKey.set(match.value, occurrences);
            }

            for (const [key, occurrences] of missingByKey) {
                missing.push({
					ruleName: occurrences[0].ruleName,
					file,
					key,
					matches: occurrences,
					targetPath: targetPath
						.split('.')
						.filter(segment => segment.length > 0),
					insertValue
				});
            }
        }

        return missing;
    }
}