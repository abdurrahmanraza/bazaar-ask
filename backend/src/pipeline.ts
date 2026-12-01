import crypto from 'crypto';
import {
  generateSqlFromQuestion,
  rewriteSqlAfterError,
} from './llm';
import { checkSql } from './sqlChecker';
import { executeReadonlySql } from './executor';
import { chooseChart, ChartDecision } from './chartChooser';
import { generateGroundedNarrative } from './narrative';
import { analyzeWhyQuestion, isWhyQuestion, WhyAnalysisResult } from './whyAnalyser';

export interface PipelineResponse {
  status: 'ok' | 'clarify' | 'out_of_scope' | 'unsafe' | 'error';
  sql?: string;
  definitionsUsed: string[];
  rows?: Record<string, unknown>[];
  columns?: string[];
  rowCount?: number;
  chart?: ChartDecision;
  explanation?: string | null;
  why?: WhyAnalysisResult['why'];
  clarification?: { question: string; options: string[] };
  message?: string;
  costUsd: number;
  latencyMs: number;
}

export async function runAskPipeline(
  question: string,
  previousContext?: { question: string; sql: string }
): Promise<PipelineResponse> {
  const totalStart = Date.now();
  const traceId = crypto.randomBytes(16).toString('hex');
  let totalCost = 0;

  if (!previousContext && isWhyQuestion(question)) {
    return analyzeWhyQuestion(question, traceId);
  }

  const gen = await generateSqlFromQuestion(question, previousContext, traceId);
    totalCost += gen.meta.costUsd;

    if (gen.output.status === 'clarify') {
      return {
        status: 'clarify',
        definitionsUsed: gen.output.definitionsUsed,
        clarification: gen.output.clarification ?? undefined,
        costUsd: totalCost,
        latencyMs: Date.now() - totalStart,
      };
    }

    if (gen.output.status === 'out_of_scope') {
      return {
        status: 'out_of_scope',
        definitionsUsed: gen.output.definitionsUsed,
        message: gen.output.reason || "This data can't answer that question.",
        costUsd: totalCost,
        latencyMs: Date.now() - totalStart,
      };
    }

    if (gen.output.status === 'unsafe') {
      return {
        status: 'unsafe',
        definitionsUsed: [],
        message:
          gen.output.reason ||
          'Refused: modifying data or accessing personal customer contact details is not allowed.',
        costUsd: totalCost,
        latencyMs: Date.now() - totalStart,
      };
    }

    if (!gen.output.sql) {
      return {
        status: 'error',
        definitionsUsed: gen.output.definitionsUsed,
        message: "Couldn't generate a valid SQL query for this question.",
        costUsd: totalCost,
        latencyMs: Date.now() - totalStart,
      };
    }

    // Check SQL in code; allow 1 controlled rewrite if check fails
    let candidateSql = gen.output.sql;
    let definitionsUsed = gen.output.definitionsUsed;
    let check = checkSql(candidateSql);

    if (!check.ok) {
      const retry = await rewriteSqlAfterError(
        question,
        candidateSql,
        check.reason || 'SQL validation failed',
        traceId
      );
      totalCost += retry.meta.costUsd;

      if (retry.output.status === 'unsafe' || retry.output.status === 'out_of_scope') {
        return {
          status: retry.output.status,
          definitionsUsed: [],
          message: retry.output.reason || "This question can't be answered safely.",
          costUsd: totalCost,
          latencyMs: Date.now() - totalStart,
        };
      }

      if (!retry.output.sql) {
        return {
          status: 'error',
          definitionsUsed,
          message: `Can't answer: ${check.reason}`,
          costUsd: totalCost,
          latencyMs: Date.now() - totalStart,
        };
      }

      candidateSql = retry.output.sql;
      if (retry.output.definitionsUsed.length > 0) {
        definitionsUsed = retry.output.definitionsUsed;
      }
      check = checkSql(candidateSql);

      if (!check.ok || !check.safeSql) {
        return {
          status: 'error',
          definitionsUsed,
          message: `Can't answer safely (${check.reason}).`,
          costUsd: totalCost,
          latencyMs: Date.now() - totalStart,
        };
      }
    }

    const execResult = await executeReadonlySql(check.safeSql!);
    const chart = chooseChart(execResult.columns, execResult.rows);
    const narrative = await generateGroundedNarrative({
      question,
      rows: execResult.rows,
      traceIdHex: traceId,
    });
    totalCost += narrative.costUsd;

    return {
      status: 'ok',
      sql: check.safeSql,
      definitionsUsed,
      rows: execResult.rows,
      columns: execResult.columns,
      rowCount: execResult.rowCount,
      chart,
      explanation: narrative.explanation,
      costUsd: Number(totalCost.toFixed(6)),
      latencyMs: Date.now() - totalStart,
    };
}
