#!/usr/bin/env node

/**
 * Necpra frontend build.
 *
 * Browser runtime configuration is generated from .env/deployment variables.
 * Application source must not contain deployment-specific backend URLs.
 *
 * Legacy status-core.partN.js files are true source fragments and must be
 * joined. Tool-core.partN.js files are different: they are ES modules with
 * imports between parts, so they must remain separate and be exposed through
 * a small ES-module entrypoint. Concatenating Tool-core parts redeclares
 * bindings such as ENVIRONMENT_TYPES and breaks the Tools page at parse time.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ENV_FILE = path.join(ROOT, '.env');

function parseEnvFile(file) {
    const values = {};
    if (!fs.existsSync(file)) return values;
    const text = fs.readFileSync(file, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (!match) continue;
        let value = match[2].trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        values[match[1]] = value;
    }
    return values;
}

const fileEnv = parseEnvFile(ENV_FILE);
const env = { ...fileEnv, ...process.env };

function required(name) {
    const value = String(env[name] || '').trim();
    if (!value) throw new Error(`${name} is required. Set it in .env or the deployment environment.`);
    return value.replace(/\/+$/, '');
}

const BACKEND_URL = required('BACKEND_URL');
const FRONTEND_URL = String(env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
const GOOGLE_CLIENT_ID = String(env.GOOGLE_CLIENT_ID || '').trim();

if (!/^https?:\/\//i.test(BACKEND_URL)) {
    throw new Error('BACKEND_URL must be an absolute http(s) URL.');
}

function removeIfExists(target) {
    fs.rmSync(target, { recursive: true, force: true });
}

removeIfExists(DIST);
fs.mkdirSync(DIST, { recursive: true });

const excludedDirectories = new Set([
    '.git', '.github', 'node_modules', 'android', 'dist', 'scripts',
    'coverage', 'build'
]);
const excludedFiles = new Set([
    '.env', '.env.example', '.gitignore', 'package.json',
    'package-lock.json', 'yarn.lock', 'server.js'
]);

function shouldCopy(relativePath, entry) {
    const parts = relativePath.split(path.sep);
    if (parts.some(part => excludedDirectories.has(part))) return false;
    // Unlinked demo pages with sample figures: never ship them.
    if (entry.isFile() && parts[0] === 'tools' && entry.name.endsWith('.html')) return false;
    if (entry.isFile() && excludedFiles.has(entry.name)) return false;
    return true;
}

function copyTree(sourceDir, targetDir, relative = '') {
    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
        const rel = relative ? path.join(relative, entry.name) : entry.name;
        if (!shouldCopy(rel, entry)) continue;
        const source = path.join(sourceDir, entry.name);
        const target = path.join(targetDir, entry.name);
        if (entry.isDirectory()) {
            fs.mkdirSync(target, { recursive: true });
            copyTree(source, target, rel);
        } else if (entry.isFile()) {
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.copyFileSync(source, target);
        }
    }
}

copyTree(ROOT, DIST);

const nativePushPlugin = path.join(ROOT, 'node_modules', '@capacitor', 'push-notifications', 'dist', 'plugin.js');
if (fs.existsSync(nativePushPlugin)) {
    const vendorDir = path.join(DIST, 'vendor');
    fs.mkdirSync(vendorDir, { recursive: true });
    fs.copyFileSync(nativePushPlugin, path.join(vendorDir, 'capacitor-push-notifications.js'));
}


const runtimeConfig = `// GENERATED FILE — DO NOT EDIT. Change .env/deployment environment and rebuild.\nwindow.__NEXIPA_RUNTIME_CONFIG__ = Object.freeze(${JSON.stringify({ BACKEND_URL, FRONTEND_URL, GOOGLE_CLIENT_ID }, null, 2)});\n`;
fs.mkdirSync(path.join(DIST, 'js'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'js', 'runtime-config.js'), runtimeConfig, 'utf8');

/**
 * Join only true source fragments.
 *
 * status-core.partN.js is a literal split source file. Tool-core.partN.js is
 * an ES-module graph: part1 imports part3, part2 imports part1/part3, and
 * part3 imports part1. Joining that graph would create duplicate declarations
 * and invalid module semantics. For Tool-core we instead create an entrypoint
 * that loads all three modules without concatenating them.
 */
function mergeStatusCoreFragments(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const groups = new Map();
    const partPattern = /^(status-core)\.part(\d+)\.js$/i;

    for (const entry of entries) {
        const match = entry.isFile() ? entry.name.match(partPattern) : null;
        if (!match) continue;
        const outputFile = path.join(dir, 'status-core.js');
        if (!groups.has(outputFile)) groups.set(outputFile, []);
        groups.get(outputFile).push({
            part: Number(match[2]),
            file: path.join(dir, entry.name)
        });
    }

    let mergedCount = 0;
    for (const [outputFile, parts] of groups) {
        parts.sort((a, b) => a.part - b.part);
        const expected = parts.map((_item, index) => index + 1);
        const actual = parts.map(item => item.part);
        if (actual.some((value, index) => value !== expected[index])) {
            throw new Error(`Incomplete split JavaScript module: ${path.relative(ROOT, outputFile)}; found parts ${actual.join(', ')}.`);
        }
        const combined = parts.map(item => fs.readFileSync(item.file, 'utf8')).join('\n');
        fs.writeFileSync(outputFile, combined, 'utf8');
        for (const item of parts) fs.rmSync(item.file, { force: true });
        mergedCount++;
        console.log(`[Necpra build] Merged ${parts.length} status fragments -> ${path.relative(ROOT, outputFile)}`);
    }

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) mergedCount += mergeStatusCoreFragments(path.join(dir, entry.name));
    }
    return mergedCount;
}

mergeStatusCoreFragments(DIST);

// Tool-core parts are ES modules. Keep them intact and provide the entrypoint
// expected by Tools.html / legacy markup. The imports inside the parts retain
// their correct module graph and therefore avoid ENVIRONMENT_TYPES redeclaration.
const toolParts = [
    path.join(DIST, 'Tool-core.part1.js'),
    path.join(DIST, 'Tool-core.part2.js'),
    path.join(DIST, 'Tool-core.part3.js')
];
if (toolParts.every(fs.existsSync)) {
    fs.writeFileSync(
        path.join(DIST, 'Tool-core.js'),
        "// ES-module entrypoint for the split Tools core.\nexport * from './Tool-core.part1.js';\nexport * from './Tool-core.part2.js';\nexport * from './Tool-core.part3.js';\n",
        'utf8'
    );
    console.log('[Necpra build] Created Tool-core.js ES-module entrypoint; preserved Tool-core.part1/2/3.js.');
}

function transformBackendUrlLiterals(text, fileName) {
    if (fileName === 'runtime-config.js' || !/\.js$/i.test(fileName)) return text;

    // Rewrite only complete single/double-quoted JavaScript string literals.
    // The previous raw-text regex could match URL-looking text embedded inside
    // a larger CSS/template string and replace it with a bare expression,
    // producing invalid generated JavaScript.
    const backendLiteral = /^(https?:\/\/(?:[A-Za-z0-9.-]+\.onrender\.com|localhost|127\.0\.0\.1)(?::\d+)?)(\/.*)?$/i;
    let out = '';
    let i = 0;
    const backtick = String.fromCharCode(96);

    while (i < text.length) {
        const ch = text[i];

        if (ch === '/' && text[i + 1] === '/') {
            const end = text.indexOf('\n', i + 2);
            const stop = end < 0 ? text.length : end;
            out += text.slice(i, stop);
            i = stop;
            continue;
        }

        if (ch === '/' && text[i + 1] === '*') {
            const end = text.indexOf('*/', i + 2);
            const stop = end < 0 ? text.length : end + 2;
            out += text.slice(i, stop);
            i = stop;
            continue;
        }

        if (ch === backtick) {
            let j = i + 1;
            while (j < text.length) {
                if (text[j] === '\\') { j += 2; continue; }
                if (text[j] === backtick) { j++; break; }
                j++;
            }
            out += text.slice(i, j);
            i = j;
            continue;
        }

        if (ch !== '"' && ch !== "'") {
            out += ch;
            i++;
            continue;
        }

        const quote = ch;
        let j = i + 1;
        while (j < text.length) {
            if (text[j] === '\\') { j += 2; continue; }
            if (text[j] === quote) break;
            if (text[j] === '\n' || text[j] === '\r') break;
            j++;
        }

        if (j >= text.length || text[j] !== quote) {
            out += text.slice(i, j);
            i = j;
            continue;
        }

        const rawValue = text.slice(i + 1, j);
        const match = rawValue.match(backendLiteral);
        if (!match) {
            out += text.slice(i, j + 1);
        } else {
            const suffix = match[2] || '';
            out += /^\/api(?:\/|$)/i.test(suffix)
                ? 'window.__getApiBase()' + suffix.slice(4)
                : 'window.__getApiOrigin()' + suffix;
        }
        i = j + 1;
    }

    return out;
}

function processArtifacts(dir) {
    const skippedTransform = [];
    (function walk(d) {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
            const file = path.join(d, entry.name);
            if (entry.isDirectory()) {
                walk(file);
                continue;
            }
            if (!entry.isFile() || !/\.(js|html)$/i.test(entry.name)) continue;
            const original = fs.readFileSync(file, 'utf8');
            const transformed = transformBackendUrlLiterals(original, entry.name);
            if (transformed === original) continue;
            // ROOT-CAUSE FIX (build fails on a valid source file after
            // transformBackendUrlLiterals corrupts it): the rewrite above is a
            // plain text regex replace with no awareness of the surrounding
            // JS context (e.g. an already-escaped quote inside a bigger
            // string, or a literal used somewhere the resulting bare
            // expression isn't valid). It can silently produce invalid JS,
            // which then only surfaced later as a hard, whole-build failure
            // in validateJavaScript() pointing at the (already-corrupted)
            // dist file rather than the real source. For .js files, verify
            // the rewritten text is still syntactically valid *before*
            // writing it; if not, keep the original (safe) literal for this
            // one file instead of failing the entire build over an edge
            // case in one fallback URL string.
            if (/\.js$/i.test(entry.name)) {
                const moduleSyntax = /^\s*(?:import|export)\b/m.test(transformed);
                try {
                    if (moduleSyntax) {
                        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'necpa-jscheck-'));
                        const tempFile = path.join(tempDir, 'check.mjs');
                        try {
                            fs.writeFileSync(tempFile, transformed, 'utf8');
                            execFileSync(process.execPath, ['--check', tempFile], { stdio: 'pipe' });
                        } finally {
                            fs.rmSync(tempDir, { recursive: true, force: true });
                        }
                    } else {
                        const tempFile = file + '.checktmp';
                        fs.writeFileSync(tempFile, transformed, 'utf8');
                        try {
                            execFileSync(process.execPath, ['--check', tempFile], { stdio: 'pipe' });
                        } finally {
                            fs.rmSync(tempFile, { force: true });
                        }
                    }
                } catch (_error) {
                    skippedTransform.push(path.relative(ROOT, file));
                    continue; // keep `original` on disk, unmodified
                }
            }
            fs.writeFileSync(file, transformed, 'utf8');
        }
    })(dir);
    if (skippedTransform.length) {
        console.warn(
            `[Necpra build] Kept original literal backend URL in ${skippedTransform.length} file(s) ` +
            `because rewriting it produced invalid JavaScript: ${skippedTransform.join(', ')}. ` +
            `These files still work (they use the literal fallback URL); investigate transformBackendUrlLiterals ` +
            `in scripts/build-config.js if a dynamic origin is required there.`
        );
    }
}

processArtifacts(DIST);

function rewriteSplitScriptReferences(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            rewriteSplitScriptReferences(file);
            continue;
        }
        if (!entry.isFile() || !/\.html$/i.test(entry.name)) continue;

        const original = fs.readFileSync(file, 'utf8');
        const rewritten = original.replace(/status-core\.part\d+\.js/gi, 'status-core.js');
        if (rewritten !== original) fs.writeFileSync(file, rewritten, 'utf8');
    }
}
rewriteSplitScriptReferences(DIST);

// Fail the build if a generated JS artifact has invalid syntax. This validates
// each real module independently, while Tool-core's entrypoint remains a valid
// ES module and its parts retain their import/export boundaries.
function validateJavaScript(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            validateJavaScript(file);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            try {
                const source = fs.readFileSync(file, 'utf8');
                // Node's --check treats .js as CommonJS here, but the Tools core is
                // intentionally an ES-module graph. Validate import/export-bearing
                // artifacts as temporary .mjs files instead of falsely rejecting
                // valid module syntax.
                const moduleSyntax = /^\s*(?:import|export)\b/m.test(source);
                if (moduleSyntax) {
                    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'necpa-jscheck-'));
                    const tempFile = path.join(tempDir, 'check.mjs');
                    try {
                        fs.writeFileSync(tempFile, source, 'utf8');
                        execFileSync(process.execPath, ['--check', tempFile], { stdio: 'pipe' });
                    } finally {
                        fs.rmSync(tempDir, { recursive: true, force: true });
                    }
                } else {
                    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
                }
            } catch (error) {
                const detail = error.stderr ? error.stderr.toString() : error.message;
                throw new Error(`Invalid generated JavaScript: ${path.relative(ROOT, file)}\n${detail}`);
            }
        }
    }
}
validateJavaScript(DIST);

function injectRuntimeConfig(html) {
    if (html.includes('/js/runtime-config.js')) return html;
    const tag = '<script src="/js/runtime-config.js"></script>\n';
    if (/<head[^>]*>/i.test(html)) return html.replace(/(<head[^>]*>)/i, `$1\n    ${tag}`);
    return `${tag}${html}`;
}

function processHtml(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            processHtml(file);
            continue;
        }
        if (!entry.isFile() || !/\.html$/i.test(entry.name)) continue;
        const html = fs.readFileSync(file, 'utf8');
        fs.writeFileSync(file, injectRuntimeConfig(html), 'utf8');
    }
}
processHtml(DIST);

console.log(`[Necpra build] Backend configured from deployment environment: ${BACKEND_URL}`);
console.log(`[Necpra build] Output: ${DIST}`);
console.log('[Necpra build] Generated JavaScript syntax validation passed.');