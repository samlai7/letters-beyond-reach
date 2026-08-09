import {
  expect,
  test as base,
  type ConsoleMessage,
  type Request,
  type WebSocket,
} from '@playwright/test'

interface CspReport {
  blockedURI: string
  effectiveDirective: string
  lineNumber: number
  sourceFile: string
  violatedDirective: string
}

interface RuntimeFindings {
  consoleErrors: string[]
  cspViolations: CspReport[]
  externalRequests: string[]
  pageErrors: string[]
}

function formatCspViolation(report: CspReport) {
  const source = report.sourceFile
    ? ` at ${report.sourceFile}:${report.lineNumber}`
    : ''
  return `${report.effectiveDirective || report.violatedDirective} blocked ${report.blockedURI || '(inline)'}${source}`
}

export const test = base.extend<{ runtimeBoundary: void }>({
  runtimeBoundary: [async ({ context, page, baseURL }, use) => {
    const appOrigin = new URL(baseURL ?? 'http://127.0.0.1:4174').origin
    const findings: RuntimeFindings = {
      consoleErrors: [],
      cspViolations: [],
      externalRequests: [],
      pageErrors: [],
    }

    const inspectURL = (url: string, kind: string) => {
      let parsed: URL
      try {
        parsed = new URL(url)
      } catch {
        return
      }

      if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return
      if (parsed.origin !== appOrigin) findings.externalRequests.push(`${kind}: ${url}`)
    }

    const onRequest = (request: Request) => inspectURL(request.url(), request.resourceType())
    const onWebSocket = (socket: WebSocket) => inspectURL(socket.url(), 'websocket')
    const onConsole = (message: ConsoleMessage) => {
      if (message.type() === 'error') findings.consoleErrors.push(message.text())
    }

    context.on('request', onRequest)
    page.on('websocket', onWebSocket)
    page.on('console', onConsole)
    page.on('pageerror', (error) => findings.pageErrors.push(error.message))

    await page.exposeFunction('__recordE2ECspViolation', (report: CspReport) => {
      findings.cspViolations.push(report)
    })
    await page.addInitScript(() => {
      window.addEventListener('securitypolicyviolation', (event) => {
        const recorder = (window as typeof window & {
          __recordE2ECspViolation?: (report: CspReport) => Promise<void>
        }).__recordE2ECspViolation

        void recorder?.({
          blockedURI: event.blockedURI,
          effectiveDirective: event.effectiveDirective,
          lineNumber: event.lineNumber,
          sourceFile: event.sourceFile,
          violatedDirective: event.violatedDirective,
        })
      })
    })

    await use(undefined)

    expect(findings.externalRequests, 'Only same-origin app resources may cross the network boundary.').toEqual([])
    expect(findings.consoleErrors, 'The browser console must remain free of errors.').toEqual([])
    expect(findings.pageErrors, 'The page must not raise uncaught runtime errors.').toEqual([])
    expect(
      findings.cspViolations.map(formatCspViolation),
      'The production Content Security Policy must not be violated.',
    ).toEqual([])
  }, { auto: true }],
})

export { expect }
