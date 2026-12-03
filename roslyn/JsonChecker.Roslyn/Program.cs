
using System.Text.Json;
using JsonChecker.Roslyn.Models;
using JsonChecker.Roslyn.Services;
using Microsoft.Build.Locator;
using Microsoft.CodeAnalysis.MSBuild;

// MSBuild must be registered before creating MSBuildWorkspace.
if (!MSBuildLocator.IsRegistered)
    MSBuildLocator.RegisterDefaults();

var jsonOptions = new JsonSerializerOptions
{
    PropertyNameCaseInsensitive = true,
    PropertyNamingPolicy = JsonNamingPolicy.CamelCase
};

// Keep the process alive and accept multiple requests.
while (await Console.In.ReadLineAsync() is { } line)
{
    try
    {
        var request = JsonSerializer.Deserialize<AnalyzeRequest>(
            line,
            jsonOptions
        );

        if (request is null || string.IsNullOrWhiteSpace(request.ProjectPath))
            throw new InvalidOperationException("Invalid analyze request.");

        using var workspace = MSBuildWorkspace.Create();

		workspace.RegisterWorkspaceFailedHandler(diagnostic =>
		{
			Console.Error.WriteLine(
				$"[Roslyn] {diagnostic.Diagnostic.Message}"
			);
		});

        var project = await ProjectLoader.LoadAsync(
            workspace,
            request.ProjectPath
        );

        var matches = await MethodAnalyzer.AnalyzeAsync(
			project,
			request.Rules,
    		request.UnsavedFiles
		);

        var response = new AnalyzeResponse
        {
            Matches = matches
        };

        // stdout is reserved for JSON responses.
        Console.WriteLine(
            JsonSerializer.Serialize(response, jsonOptions)
        );
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine(
            $"[Roslyn Error] {exception}"
        );

        Console.WriteLine(
            JsonSerializer.Serialize(
                new AnalyzeResponse(),
                jsonOptions
            )
        );
    }
}
