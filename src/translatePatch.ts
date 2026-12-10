import * as tabbyCore from 'tabby-core'

interface DirectiveProto {
    __ttoTranslatePatched?: boolean
    updateValue?: (key: unknown, node: unknown, translations?: unknown) => void
    setContent?: (node: TextNodeLike | null | undefined, content: string) => void
}

interface TextNodeLike {
    nodeType?: number
    lastKey?: unknown
    lookupKey?: unknown
    textContent?: string | null
    data?: string | null
}

interface NgModuleLike {
    name?: string
    ɵmod?: {
        exports?: unknown
        declarations?: unknown
        imports?: unknown
    }
    __annotations__?: Array<{
        exports?: unknown
        imports?: unknown
        declarations?: unknown
    }>
}

function resolveList(value: unknown): unknown[] {
    const resolved = typeof value === 'function' ? (value as () => unknown)() : value
    return Array.isArray(resolved) ? resolved : []
}

function collectCandidateModules(coreMod: NgModuleLike): NgModuleLike[] {
    const candidates: NgModuleLike[] = []
    const seen = new Set<unknown>()

    const addItems = (raw: unknown): void => {
        for (const item of resolveList(raw)) {
            if (item && (typeof item === 'function' || typeof item === 'object') && !seen.has(item)) {
                seen.add(item)
                candidates.push(item as NgModuleLike)
            }
        }
    }

    addItems(coreMod.ɵmod?.exports)
    addItems(coreMod.ɵmod?.imports)

    const reflectAnnotations = (Reflect as unknown as { getMetadata?: (k: string, t: unknown) => unknown })
        ?.getMetadata?.('annotations', coreMod)
    for (const ann of resolveList(reflectAnnotations)) {
        const a = ann as { exports?: unknown; imports?: unknown }
        addItems(a?.exports)
        addItems(a?.imports)
    }

    for (const ann of resolveList(coreMod.__annotations__)) {
        const a = ann as { exports?: unknown; imports?: unknown }
        addItems(a?.exports)
        addItems(a?.imports)
    }

    return candidates
}

function isTranslateDirectiveCtor(candidate: unknown): candidate is { prototype: DirectiveProto } {
    if (typeof candidate !== 'function') {
        return false
    }
    const proto = candidate.prototype as DirectiveProto | undefined
    return Boolean(
        proto &&
        typeof proto.updateValue === 'function' &&
        typeof proto.setContent === 'function',
    )
}

function findTranslateDirective(): { prototype: DirectiveProto } | null {
    const modRecord = tabbyCore as unknown as { default?: unknown }
    const coreMod = (modRecord?.default ?? tabbyCore) as NgModuleLike | undefined
    if (!coreMod) {
        return null
    }

    const modules = collectCandidateModules(coreMod)
    const translateMod = modules.find((m) => {
        if (m?.name === 'TranslateModule') {
            return true
        }
        const items = [
            ...resolveList(m?.ɵmod?.exports),
            ...resolveList(m?.ɵmod?.declarations),
        ]
        return items.some(isTranslateDirectiveCtor)
    })

    if (!translateMod) {
        return null
    }

    const exportedAndDeclared = [
        ...resolveList(translateMod.ɵmod?.exports),
        ...resolveList(translateMod.ɵmod?.declarations),
    ]
    for (const item of exportedAndDeclared) {
        if (isTranslateDirectiveCtor(item)) {
            return item
        }
    }

    return null
}

/**
 * Runtime workaround for ngx-translate TranslateDirective in English UI:
 * upstream only caches `node.lastKey` when `res !== key`, causing every
 * Angular change-detection pass to rewrite DOM textContent and force Commit.
 */
export function patchTranslateDirective(): boolean {
    const TranslateDirective = findTranslateDirective()
    if (!TranslateDirective) {
        console.warn('[tabby-tab-overview] TranslateDirective not found; skipping perf patch')
        return false
    }

    const proto = TranslateDirective.prototype
    if (proto.__ttoTranslatePatched) {
        return true
    }

    const origSetContent = proto.setContent
    if (typeof origSetContent !== 'function') {
        console.warn('[tabby-tab-overview] TranslateDirective.setContent missing; skipping perf patch')
        return false
    }

    proto.setContent = function (
        this: { key?: unknown },
        node: TextNodeLike | null | undefined,
        content: string,
    ): void {
        if (!node) {
            return
        }

        if (node.nodeType === 3 && node.lastKey == null) {
            const key = this.key || node.lookupKey
            if (key) {
                node.lastKey = key
            }
        }

        const current =
            node.textContent !== undefined && node.textContent !== null
                ? node.textContent
                : node.data
        if (current === content) {
            return
        }

        origSetContent.call(this, node, content)
    }

    proto.__ttoTranslatePatched = true
    console.info('[tabby-tab-overview] Patched TranslateDirective (English cache + DOM no-op guard)')
    return true
}
