
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using JsonChecker.Roslyn.Models;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Text;

namespace JsonChecker.Roslyn.Services;

public static class MethodAnalyzer
{
    public static async Task<List<MethodMatch>> AnalyzeAsync(
        Project project,
        List<AnalyzeRule> rules,
        List<UnsavedFile> unsavedFiles)
    {
        List<MethodMatch> matches = [];

        var unsavedFileMap = unsavedFiles.ToDictionary(
            file => Path.GetFullPath(file.File),
            file => file.Content,
            OperatingSystem.IsWindows()
                ? StringComparer.OrdinalIgnoreCase
                : StringComparer.Ordinal
        );

        foreach (var document in project.Documents)
        {
            if (string.IsNullOrEmpty(document.FilePath))
                continue;

            var documentPath = Path.GetFullPath(document.FilePath);

            var matchingRules = rules.Where(rule =>
                rule.Files.Any(file =>
                    string.Equals(
                        Path.GetFullPath(file),
                        documentPath,
                        OperatingSystem.IsWindows()
                            ? StringComparison.OrdinalIgnoreCase
                            : StringComparison.Ordinal
                    )
                )
            ).ToList();

            if (matchingRules.Count == 0)
                continue;

            // Use the current editor content when available.
            var analysisDocument = document;

            if (unsavedFileMap.TryGetValue(
                documentPath,
                out var unsavedContent))
            {
                analysisDocument = document.WithText(
                    SourceText.From(unsavedContent)
                );
            }

            var syntaxTree = await analysisDocument.GetSyntaxTreeAsync();

            if (syntaxTree is null)
                continue;

            var semanticModel = await analysisDocument.GetSemanticModelAsync();

            if (semanticModel is null)
                continue;

            var root = await syntaxTree.GetRootAsync();

            var invocations = root.DescendantNodes()
                .OfType<InvocationExpressionSyntax>();

            foreach (var invocation in invocations)
            {
                var symbolInfo = semanticModel.GetSymbolInfo(invocation);

                if (symbolInfo.Symbol is not IMethodSymbol methodSymbol)
                    continue;

                foreach (var rule in matchingRules)
                {
                    if (!MatchesMethod(methodSymbol, rule.Method))
                        continue;

                    if (rule.Argument < 0 ||
                        rule.Argument >= invocation.ArgumentList.Arguments.Count)
                        continue;

                    var argument = invocation.ArgumentList.Arguments[rule.Argument];

                    var constant = semanticModel.GetConstantValue(
                        argument.Expression
                    );

                    if (!constant.HasValue ||
                        constant.Value is not string value)
                        continue;

                    var location = argument.Expression.GetLocation();
                    var linePosition = location.GetLineSpan().StartLinePosition;

                    var projectDirectory = Path.GetDirectoryName(
                        project.FilePath
                    )!;

                    matches.Add(new MethodMatch
                    {
                        RuleName = rule.Name,

                        File = Path.GetRelativePath(
                            projectDirectory,
                            documentPath
                        ).Replace('\\', '/'),

                        Method = rule.Method,
                        ArgumentIndex = rule.Argument,
                        Value = value,

                        Start = argument.Expression.SpanStart,
                        Length = argument.Expression.Span.Length,

                        Line = linePosition.Line,
                        Column = linePosition.Character
                    });
                }
            }
        }

        return matches;
    }

    private static bool MatchesMethod(
        IMethodSymbol method,
        string configuredMethod)
    {
        var methodName = $"{method.ContainingType.Name}.{method.Name}";

        var fullyQualifiedName =
            $"{method.ContainingType.ToDisplayString()}.{method.Name}";

        return string.Equals(
                   methodName,
                   configuredMethod,
                   StringComparison.Ordinal
               )
               ||
               fullyQualifiedName.EndsWith(
                   "." + configuredMethod,
                   StringComparison.Ordinal
               );
    }
}
