
export interface CheckerConfig {
    rules: CheckerRule[];
}

export interface CheckerRule {
    name: string;
    enabled: boolean;

    source: {
        include: string[];
        exclude: string[];
        method: string;
        argument: number;
    };

    target: {
        files: string[];
        path: string;
    	previewFile?: string;
    };

    insert: {
        value: unknown;
    };
}
