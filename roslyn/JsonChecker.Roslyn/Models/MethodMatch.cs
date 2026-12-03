using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace JsonChecker.Roslyn.Models;

public sealed class MethodMatch
{
	public string RuleName { get; set; } = string.Empty;
    public string File { get; set; } = string.Empty;

    public string Method { get; set; } = string.Empty;

    public int ArgumentIndex { get; set; }

    public string Value { get; set; } = string.Empty;

    public int Start { get; set; }

    public int Length { get; set; }

    public int Line { get; set; }

    public int Column { get; set; }
}
