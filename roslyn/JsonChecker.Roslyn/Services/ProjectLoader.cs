using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.MSBuild;

namespace JsonChecker.Roslyn.Services;

public static class ProjectLoader
{
    public static async Task<Project> LoadAsync(
        MSBuildWorkspace workspace,
        string projectPath)
    {
        if (!File.Exists(projectPath))
            throw new FileNotFoundException(
                "C# project file not found.",
                projectPath
            );

        return await workspace.OpenProjectAsync(projectPath);
    }
}
