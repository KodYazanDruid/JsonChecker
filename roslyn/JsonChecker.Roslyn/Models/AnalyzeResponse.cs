using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace JsonChecker.Roslyn.Models;

public sealed class AnalyzeResponse
{
    public List<MethodMatch> Matches { get; set; } = [];
}
