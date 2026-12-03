import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

import type * as Core from '@actions/core';
import type * as TS from 'typescript';
import type typescript from 'typescript';

type Ts = typeof typescript;

type Edit = { pos: number; end: number; text: string };

const MAX_BUFFER_SIZE = 50 * 1024 * 1024;

function git(cwd: string, ...args: string[]) {
    return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER_SIZE, stdio: ['ignore', 'pipe', 'pipe'] });
}

/**
 * The latest stable (non-prerelease) tag that precedes `ref`.
 */
export function previousRelease(cwd: string, ref: string) {
    return git(cwd, 'describe', '--tags', '--abbrev=0', '--exclude=*-*', `${ref}^`).trim();
}

function readReport(cwd: string, ref: string, report: string) {
    try {
        return git(cwd, 'show', `${ref}:${report}`);
    } catch {
        throw new Error(`There is no API report at ${ref}:${report}. Pass \`previous-ref\` to compare against a release that has one.`);
    }
}

function nameOf(ts: Ts, node: TS.Node) {
    const name = ts.getNameOfDeclaration(node as TS.Declaration);
    return name && (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name)) ? name.text : undefined;
}

function membersOf(ts: Ts, node: TS.Node): readonly TS.Node[] {
    if (ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)) return node.members;
    if (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type)) return node.type.members;
    return [];
}

function topLevelDeclarations(ts: Ts, source: TS.SourceFile) {
    return source.statements.flatMap((statement): TS.Node[] => (ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : [statement]));
}

/**
 * Lists the symbols an API Extractor report describes: `Name` for every declaration and `Name.member` for its direct members.
 */
export function surface(ts: Ts, report: string) {
    const code = report.slice(report.indexOf('```ts') + 5, report.lastIndexOf('```'));
    const source = ts.createSourceFile('report.d.ts', code, ts.ScriptTarget.Latest, true);
    const symbols = new Set<string>();
    for (const node of topLevelDeclarations(ts, source)) {
        const name = nameOf(ts, node);
        if (!name) continue;
        symbols.add(name);
        for (const member of membersOf(ts, node)) {
            const memberName = nameOf(ts, member);
            if (memberName && !ts.isConstructorDeclaration(member)) symbols.add(`${name}.${memberName}`);
        }
    }
    return symbols;
}

/**
 * The symbols that need a tag: new declarations, and new members of declarations that already existed.
 * Members of a new declaration are covered by its tag.
 */
export function newSymbols(before: Set<string>, after: Set<string>) {
    return [...after].filter((symbol) => {
        if (before.has(symbol)) return false;
        const dot = symbol.indexOf('.');
        return dot === -1 || before.has(symbol.slice(0, dot));
    });
}

function sinceEdit(ts: Ts, node: TS.Node, tag: string): Edit {
    const source = node.getSourceFile();
    const host = ts.isVariableDeclaration(node) ? node.parent.parent : node;
    const start = host.getStart(source);
    const lineStart = source.getLineStarts()[source.getLineAndCharacterOfPosition(start).line];
    const indent = /^\s*/.exec(source.text.slice(lineStart, start))![0];
    const doc = ts.getJSDocCommentsAndTags(host).filter((jsDoc) => ts.isJSDoc(jsDoc)).at(-1);

    if (!doc) return { pos: lineStart, end: lineStart, text: `${indent}/**\n${indent} * ${tag}\n${indent} */\n` };

    const text = source.text.slice(doc.pos, doc.end);
    if (!text.includes('\n')) {
        const body = text.slice(3, -2).trim();
        const lines = body ? [body, tag] : [tag];
        return { pos: doc.pos, end: doc.end, text: `/**\n${lines.map((line) => `${indent} * ${line}\n`).join('')}${indent} */` };
    }

    const close = doc.end - 2;
    const closeLineStart = source.text.lastIndexOf('\n', close) + 1;
    if (/^\s*\*?\s*$/.test(source.text.slice(closeLineStart, close))) {
        return { pos: closeLineStart, end: closeLineStart, text: `${indent} * ${tag}\n` };
    }
    const contentEnd = source.text.slice(0, close).trimEnd().length;
    return { pos: contentEnd, end: close, text: `\n${indent} * ${tag}\n${indent} ` };
}

/**
 * Adds `@since Added in <version>` to the declarations of `symbols` that `entry` exports and edits the files in place.
 */
export function annotate(ts: Ts, { cwd, entry, symbols, version, exclude }: { cwd: string; entry: string; symbols: string[]; version: string; exclude: string[] }) {
    const program = ts.createProgram([resolve(cwd, entry)], {
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        target: ts.ScriptTarget.ESNext,
        allowJs: true,
        noEmit: true,
    });
    const checker = program.getTypeChecker();
    const entrySource = program.getSourceFile(resolve(cwd, entry));
    const entrySymbol = entrySource && checker.getSymbolAtLocation(entrySource);
    if (!entrySymbol) throw new Error(`${entry} does not exist or exports nothing.`);

    const inRepository = (file: string) => !relative(cwd, file).startsWith('..') && !file.split(sep).includes('node_modules');
    const exported = new Map<string, TS.Declaration[]>();
    for (const symbol of checker.getExportsOfModule(entrySymbol)) {
        const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
        exported.set(symbol.name, (target.declarations ?? []).filter((declaration) => inRepository(declaration.getSourceFile().fileName)));
    }

    const tag = `@since Added in ${version}`;
    const edits = new Map<string, Edit[]>();
    const tagged: string[] = [];
    const skipped: string[] = [];

    for (const symbol of symbols) {
        const dot = symbol.indexOf('.');
        const [parent, member] = dot === -1 ? [symbol, undefined] : [symbol.slice(0, dot), symbol.slice(dot + 1)];
        const declarations = exported.get(parent);
        if (!declarations) {
            skipped.push(`${symbol}: not exported by ${entry}`);
            continue;
        }
        const node = member === undefined ? declarations[0] : declarations.flatMap((declaration) => membersOf(ts, declaration)).find((candidate) => nameOf(ts, candidate) === member);
        if (!node) {
            skipped.push(`${symbol}: not declared in the repository`);
            continue;
        }

        const source = node.getSourceFile();
        const file = relative(cwd, source.fileName);
        const location = `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
        const tags = ts.getJSDocTags(node).map((jsDocTag) => jsDocTag.tagName.text);
        const reason = exclude.some((prefix) => file.startsWith(prefix)) ? 'excluded'
            : tags.includes('since') ? 'already tagged'
                : tags.includes('deprecated') ? 'deprecated'
                    : undefined;
        if (reason) {
            skipped.push(`${symbol}: ${reason} (${location})`);
            continue;
        }

        edits.set(source.fileName, [...(edits.get(source.fileName) ?? []), sinceEdit(ts, node, tag)]);
        tagged.push(`${symbol} (${location})`);
    }

    for (const [file, fileEdits] of edits) {
        let text = readFileSync(file, 'utf8');
        for (const edit of fileEdits.sort((a, b) => b.pos - a.pos)) text = text.slice(0, edit.pos) + edit.text + text.slice(edit.end);
        writeFileSync(file, text);
    }

    return { tagged, skipped };
}

export async function main({ ts, core, env }: { ts: Ts; core: typeof Core; env: Record<string, string | undefined> }) {
    try {
        const cwd = env.GITHUB_WORKSPACE ?? process.cwd();
        const version = env.VERSION ?? '';
        if (!version) throw new Error('The `version` input is required.');

        const ref = env.REF || `v${version}`;
        const previousRef = env.PREVIOUS_REF || previousRelease(cwd, ref);
        const { name } = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8')) as { name: string };
        const report = env.REPORT || `docs/public-api/${name.replace('@', '').replace('/', '-')}.api.md`;

        const symbols = newSymbols(surface(ts, readReport(cwd, previousRef, report)), surface(ts, readReport(cwd, ref, report)));
        const { tagged, skipped } = annotate(ts, {
            cwd,
            entry: env.ENTRY || 'src/index.ts',
            symbols,
            version,
            exclude: (env.EXCLUDE ?? '').split(/\s+/).filter(Boolean),
        });

        core.info(`Compared ${report} at ${previousRef} and ${ref}: ${symbols.length} new symbols, ${tagged.length} tagged.`);
        for (const line of tagged) core.info(`  tagged ${line}`);
        for (const line of skipped) core.info(`  skipped ${line}`);
        core.setOutput('tagged', tagged.length);
        core.setOutput('previous-ref', previousRef);

        const list = (items: string[]) => items.map((item) => `- \`${item}\``).join('\n') || 'None';
        await core.summary.addRaw(`### \`@since\` tags for ${version}\n\nTagged:\n\n${list(tagged)}\n\nSkipped:\n\n${list(skipped)}\n`).write();
    } catch (e) {
        core.setFailed((e as Error).message);
    }
}
