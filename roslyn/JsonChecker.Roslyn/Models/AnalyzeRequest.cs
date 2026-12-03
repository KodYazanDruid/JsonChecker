using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace JsonChecker.Roslyn.Models;

public sealed class AnalyzeRequest
{
    public string ProjectPath { get; set; } = string.Empty;

    public List<AnalyzeRule> Rules { get; set; } = [];

    public List<UnsavedFile> UnsavedFiles { get; set; } = [];
}

public sealed class AnalyzeRule
{
    public string Name { get; set; } = string.Empty;
    public string Method { get; set; } = string.Empty;
    public int Argument { get; set; }
    public List<string> Files { get; set; } = [];
}

public sealed class UnsavedFile
{
    public string File { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
}